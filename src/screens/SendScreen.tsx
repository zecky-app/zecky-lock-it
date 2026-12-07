import { fitMemo, MEMO_MAX_BYTES, memoBytes } from '../lib/memo';
import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera } from 'react-native-camera-kit';
import { Tools } from 'react-native-zcash';
import Svg, { Line } from 'react-native-svg';
import { Button } from '../components/Button';
import {
  BrassButton,
  RoomHeader,
  SheetCorner,
  SheetHeader,
  usePlateStyle,
  ZeckyLock,
} from '../components/lock';
import { Confirming } from '../components/Confirming';
import { Icon } from '../components/Icon';
import { NETWORK } from '../config';
import type { Currency } from '../config';
import { addContact, contactName, useContacts } from '../lib/contacts';
import { NU7_PAUSED, isPaymentSaved, savedDetail } from '../lib/errors';
import {
  isMultiRecipient,
  parseScanned,
  paymentUriProblem,
} from '../lib/paymentUri';
import { waitingPayments } from '../lib/sentLog';
import { isOwnAddress } from '../lib/transactions';
import { torBlocksRelease, useTorWanted } from '../lib/tor';
import { nu7Pauses } from '../lib/upgrades';
import { SecurityKeyError, useSecurityKeys } from '../lib/securityKey';
import { slowestWaiting, waitingText } from '../lib/confirmations';
import { fiatEditable, fiatToZatoshi, formatFiat } from '../lib/price';
import {
  Unit,
  confirmingZatoshi,
  formatDisplay,
  formatExact,
  formatZec,
  isTransparentAddress,
  parseAmount,
  shortenAddress,
  toEditable,
  ambiguousZec,
} from '../lib/zec';
import { fonts, makeStyles, space, useColors } from '../theme';
import type { Wallet } from '../wallet/useSynchronizer';

interface Props {
  visible: boolean;
  wallet: Wallet;
  /** Display unit, shared with the home screen. */
  unit: Unit;
  onToggleUnit: () => void;
  /** Chosen fiat currency and its current price per ZEC, when known. */
  currency: Currency | null;
  price: number | undefined;
  /** A payment was broadcast: its id and the amount the receiver gets. */
  onSent: (txId: string, zatoshi: string) => void;
  onClose: () => void;
  /**
   * Audit C-22: "Send again" for an expired payment fills in its address
   * and note; the amount is typed again and shown on the receipt.
   */
  prefill?: { address: string; memo: string } | null;
}

interface Review {
  toAddress: string;
  zatoshi: string;
  memo: string;
  fee: string;
  proposalBase64: string;
}

type Step =
  | { name: 'form' }
  | { name: 'scan' }
  | { name: 'contacts' }
  | { name: 'review'; review: Review }
  | { name: 'sent'; txId: string }
  | { name: 'saved'; message: string; detail: string | null };

export function SendScreen({
  visible,
  wallet,
  unit,
  onToggleUnit,
  currency,
  price,
  onSent,
  onClose,
  prefill,
}: Props) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const plate = usePlateStyle();
  const { height } = useWindowDimensions();
  const [step, setStep] = useState<Step>({ name: 'form' });
  const [address, setAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [max, setMax] = useState(false);
  // The private note stays out of the way until asked for.
  const [noteOpen, setNoteOpen] = useState(false);
  const [fiatMode, setFiatMode] = useState(false);
  const contacts = useContacts();
  const confirming = confirmingZatoshi(wallet);
  // N1: with Tor wanted, nothing is released until Tor is connected.
  const torWanted = useTorWanted();
  const nu7Paused = nu7Pauses(wallet.networkHeight);
  const torBlocked = nu7Paused || torBlocksRelease(torWanted, wallet.tor);
  const [newName, setNewName] = useState('');
  const saveContact = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!(await Tools.isValidAddress(address.trim(), NETWORK))) {
        setError('That is not a valid Zcash address.');
        return;
      }
      await addContact(newName, address);
      setStep({ name: 'form' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Start clean every time the sheet opens (or from "Send again").
  useEffect(() => {
    if (visible) {
      setStep({ name: 'form' });
      setAddress(prefill?.address ?? '');
      setAmount('');
      setMemo(prefill?.memo ?? '');
      setMax(false);
      setNoteOpen((prefill?.memo ?? '') !== '');
      setFiatMode(false);
      setBusy(false);
      setError(null);
    }
  }, [visible, prefill]);

  const transparent = isTransparentAddress(address);

  // Typing in fiat needs both a chosen currency and a price to convert at.
  const fiat =
    fiatMode && currency != null && price != null ? { currency, price } : null;
  const parseTyped = (text: string) =>
    fiat != null ? fiatToZatoshi(text, fiat.price) : parseAmount(text, unit);
  const approx = (zatoshi: string) =>
    currency != null && price != null
      ? ` · ≈ ${formatFiat(zatoshi, price, currency)}`
      : '';

  // In Max mode the field shows the whole spendable balance in the chosen
  // unit, e.g. "100,000" zats, "0.001" ZEC or "4.12" in fiat.
  const maxText =
    fiat != null
      ? fiatEditable(wallet.spendableZatoshi, fiat.price)
      : unit === 'ZEC'
      ? formatZec(wallet.spendableZatoshi, 3).replace(/,/g, '')
      : formatDisplay(wallet.spendableZatoshi, 'zats');

  const onScanned = (text: string) => {
    // The camera can report the same code several times in a row.
    if (step.name !== 'scan') return;
    const problem = paymentUriProblem(text);
    const scanned =
      isMultiRecipient(text) || problem != null ? null : parseScanned(text);
    if (problem != null) {
      setError(
        problem === 'required'
          ? 'This payment request asks for something Zecky does not support, so nothing was filled in. Ask for a plain address or a simpler request.'
          : problem === 'amount'
          ? 'The amount in this payment request cannot be read, so nothing was filled in. Ask the receiver for a new code.'
          : 'This payment request names something twice, so it is unclear what to pay. Nothing was filled in.',
      );
    } else if (isMultiRecipient(text)) {
      setError(
        'This payment request asks to pay several people at once. Zecky sends to one address at a time, so nothing was filled in.',
      );
    } else if (scanned == null) {
      setError('That code is not a Zcash address.');
    } else {
      setError(null);
      setAddress(scanned.address);
      // Audit C-14: a scanned code is a new payment. Nothing from the last
      // one carries over (the fee choice, the note), and a scanned amount is
      // always in ZEC, so it is never read as dollars.
      setFeeIncluded(false);
      setMemo('');
      if (scanned.zatoshi != null) {
        setMax(false);
        setFiatMode(false);
        setAmount(toEditable(scanned.zatoshi, unit));
      }
    }
    setStep({ name: 'form' });
  };

  // Switch what the amount is typed in, converting what is already there.
  const chooseInput = (target: Unit | 'fiat') => {
    const typed = parseTyped(amount);
    if (target === 'fiat') {
      if (price == null) return;
      if (typed != null) setAmount(fiatEditable(typed, price));
      setFiatMode(true);
      return;
    }
    if (typed != null) setAmount(toEditable(typed, target));
    setFiatMode(false);
    if (target !== unit) onToggleUnit();
  };

  // The network fee on top of the amount (default), or taken out of it so
  // the total that leaves the lock is exactly what was typed.
  const [feeIncluded, setFeeIncluded] = useState(false);
  // While the keypad is open the lock steps aside, so the address, the
  // amount and the fee choice stay in view above Review.
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () =>
      setKeyboardOpen(true),
    );
    const hide = Keyboard.addListener('keyboardWillHide', () =>
      setKeyboardOpen(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const review = async () => {
    const toAddress = address.trim();
    const typed = max ? null : parseTyped(amount);
    if (toAddress === '') return setError('Enter the address to send to.');
    if (
      !max &&
      typed == null &&
      fiat == null &&
      unit === 'ZEC' &&
      ambiguousZec(amount)
    ) {
      const [whole, part] = amount.trim().split(',');
      return setError(
        `Is that ${whole}.${
          part.replace(/0+$/, '') || '0'
        } ZEC or ${whole}${part} ZEC? Type ${whole}.${part} or ${whole}${part}.`,
      );
    }
    if (!max && typed == null) {
      return setError(
        fiat != null
          ? `Enter an amount in ${fiat.currency}, for example 5.00.`
          : unit === 'ZEC'
          ? 'Enter an amount in ZEC, for example 0.025.'
          : 'Enter a whole number of zats, for example 250,000.',
      );
    }
    if (typed != null && BigInt(typed) > BigInt(wallet.spendableZatoshi)) {
      return setError(
        `You have ${formatExact(
          wallet.spendableZatoshi,
          unit,
        )} available to send.`,
      );
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await Tools.isValidAddress(toAddress, NETWORK))) {
        setError('That is not a valid Zcash address.');
        return;
      }
      // Priced while behind, a payment can expire before it is sent.
      await wallet.checkCaughtUp('send');
      const cleanMemo = transparent ? '' : memo.trim();
      const memoOrNone = cleanMemo === '' ? undefined : cleanMemo;
      let zatoshi: string;
      let proposal;
      if (typed == null) {
        ({ proposal, zatoshi } = await wallet.proposeMax({
          toAddress,
          memo: memoOrNone,
        }));
      } else if (!feeIncluded) {
        zatoshi = typed;
        proposal = await wallet.proposeTransfer({
          zatoshi,
          toAddress,
          memo: memoOrNone,
        });
      } else {
        // Fee included: ask the engine for the fee, then send the amount
        // minus that fee. The fee can change with the amount (fewer notes
        // needed), so repeat until amount plus fee fits what was typed.
        const total = BigInt(typed);
        let fee = BigInt(
          (
            await wallet.proposeTransfer({
              zatoshi: typed,
              toAddress,
              memo: memoOrNone,
            })
          ).totalFee,
        );
        let found: {
          zatoshi: string;
          proposal: Awaited<ReturnType<Wallet['proposeTransfer']>>;
        } | null = null;
        for (let i = 0; i < 3 && found == null; i++) {
          const net = total - fee;
          if (net <= 0n) break;
          const p = await wallet.proposeTransfer({
            zatoshi: net.toString(),
            toAddress,
            memo: memoOrNone,
          });
          const next = BigInt(p.totalFee);
          if (net + next <= total) {
            found = { zatoshi: net.toString(), proposal: p };
          } else fee = next;
        }
        if (found == null) {
          setError(
            'This amount is too small to cover the network fee. Enter a larger amount.',
          );
          return;
        }
        ({ zatoshi, proposal } = found);
      }
      setStep({
        name: 'review',
        review: {
          toAddress,
          zatoshi,
          memo: cleanMemo,
          fee: proposal.totalFee,
          proposalBase64: proposal.proposalBase64,
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Self-audit F1: a second tap before the button shows busy must never
  // start a second send. Set synchronously, before anything else.
  const sendingNow = useRef(false);
  const send = async (r: Review) => {
    if (sendingNow.current) return;
    sendingNow.current = true;
    setBusy(true);
    setError(null);
    try {
      const txId = await wallet.sendProposal(r.proposalBase64);
      setStep({ name: 'sent', txId });
      onSent(txId, r.zatoshi);
    } catch (e) {
      // Closing the security key sheet: nothing was made, stay on the
      // receipt without an error.
      if (e instanceof SecurityKeyError && e.reason === 'cancelled') return;
      const message = e instanceof Error ? e.message : String(e);
      // Created but not delivered: leave the review screen, so there is no
      // "Send now" left to tap a second time.
      if (isPaymentSaved(e)) {
        setStep({ name: 'saved', message, detail: savedDetail(e) });
      } else setError(message);
    } finally {
      sendingNow.current = false;
      setBusy(false);
    }
  };

  const waiting = waitingPayments(wallet.transactions).length;
  const keyNeeded = useSecurityKeys().keys.length > 0;

  // On "Released", the open lock closes again after a moment.
  const [closedAgain, setClosedAgain] = useState(false);
  useEffect(() => {
    if (step.name !== 'sent' && step.name !== 'saved') {
      setClosedAgain(false);
      return;
    }
    const t = setTimeout(() => setClosedAgain(true), 600);
    return () => clearTimeout(t);
  }, [step.name]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={busy ? undefined : onClose}
    >
      <View
        style={[
          styles.safe,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <KeyboardAvoidingView
          style={styles.container}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {(step.name === 'contacts' || step.name === 'scan') && (
            <SheetCorner />
          )}
          {step.name === 'form' && (
            <>
              <ScrollView
                contentContainerStyle={styles.scroll}
                keyboardShouldPersistTaps="handled"
              >
                <RoomHeader
                  open
                  compact={height < 800}
                  bare={keyboardOpen}
                  title="Send Zcash"
                  subtitle={
                    keyboardOpen
                      ? undefined
                      : 'Taken out of the lock. Everything else stays locked.'
                  }
                />
                {BigInt(wallet.totalZatoshi) === 0n && (
                  <View style={[plate, styles.emptyPlate]}>
                    <Text style={styles.emptyTitle}>Nothing to send yet</Text>
                    <Text style={styles.emptyText}>
                      Receive Zcash first. It can be sent about 4 minutes after
                      it arrives.
                    </Text>
                  </View>
                )}
                {waiting > 0 && (
                  <Text style={[styles.error, styles.noTop]}>
                    {waiting === 1
                      ? 'A payment from this phone is still waiting to go out.'
                      : `${waiting} payments from this phone are still waiting to go out.`}{' '}
                    It goes out by itself once the network can be reached. Check
                    Activity before sending again.
                  </Text>
                )}

                <View style={[plate, styles.formCard]}>
                  {/* To */}
                  <View style={styles.fieldHead}>
                    <Text style={styles.fieldLabel}>TO</Text>
                    <View style={styles.toActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Contacts"
                        hitSlop={10}
                        onPress={() => {
                          setError(null);
                          setNewName('');
                          setStep({ name: 'contacts' });
                        }}
                        style={styles.iconButton}
                      >
                        <Icon name="person" size={18} />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Scan a QR code"
                        hitSlop={10}
                        onPress={() => {
                          setError(null);
                          setStep({ name: 'scan' });
                        }}
                        style={styles.iconButton}
                      >
                        <Icon name="scan" size={18} />
                      </Pressable>
                    </View>
                  </View>
                  <TextInput
                    style={styles.toInput}
                    value={address}
                    onChangeText={setAddress}
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    placeholder="Zcash address"
                    placeholderTextColor={colors.goldDim}
                    selectionColor={colors.gold}
                  />
                  {contactName(contacts, address) != null && (
                    <Text style={styles.contactLine}>
                      ✓ {contactName(contacts, address)}
                    </Text>
                  )}
                  {transparent && (
                    <Text style={styles.warnLine}>
                      Transparent address: the amount and the recipient’s
                      address will be public.
                    </Text>
                  )}

                  <View style={styles.rule} />

                  {/* Amount */}
                  <View style={styles.fieldHead}>
                    <Text style={styles.fieldLabel}>AMOUNT</Text>
                    <View style={styles.unitSwitch}>
                      {(
                        [
                          'ZEC',
                          'zats',
                          ...(currency != null && price != null
                            ? (['fiat'] as const)
                            : []),
                        ] as const
                      ).map(option => {
                        const on =
                          option === 'fiat'
                            ? fiat != null
                            : fiat == null && option === unit;
                        return (
                          <Pressable
                            key={option}
                            accessibilityRole="button"
                            accessibilityState={{ selected: on }}
                            onPress={() => chooseInput(option)}
                          >
                            <Text
                              style={[styles.unitOption, on && styles.unitOn]}
                            >
                              {option === 'fiat' ? currency : option}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                  <TextInput
                    style={styles.amountInput}
                    value={max ? maxText : amount}
                    onChangeText={text => {
                      setMax(false);
                      setAmount(text);
                    }}
                    keyboardType={
                      fiat != null || unit === 'ZEC'
                        ? 'decimal-pad'
                        : 'number-pad'
                    }
                    placeholder={
                      fiat != null ? '0.00' : unit === 'ZEC' ? '0.000' : '0'
                    }
                    placeholderTextColor={colors.textMuted}
                    selectionColor={colors.gold}
                  />
                  <View style={styles.amountFoot}>
                    <Text style={styles.hint}>
                      {max
                        ? 'Everything; the fee comes out of it.'
                        : fiat != null && parseTyped(amount) != null
                        ? `≈ ${formatExact(parseTyped(amount) ?? '0', unit)}`
                        : `${formatExact(
                            wallet.spendableZatoshi,
                            unit,
                          )}${approx(wallet.spendableZatoshi)} available`}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: max }}
                      hitSlop={10}
                      onPress={() => {
                        setAmount('');
                        setMax(!max);
                      }}
                      style={[styles.maxChip, max && styles.maxChipOn]}
                    >
                      <Text style={[styles.maxLabel, max && styles.maxLabelOn]}>
                        Max
                      </Text>
                    </Pressable>
                  </View>
                  {!max && (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: feeIncluded }}
                      hitSlop={8}
                      onPress={() => setFeeIncluded(f => !f)}
                      style={styles.feeRow}
                    >
                      <View style={[styles.box, feeIncluded && styles.boxOn]}>
                        {feeIncluded && <Text style={styles.boxTick}>✓</Text>}
                      </View>
                      <Text style={styles.feeText}>
                        {feeIncluded
                          ? 'Fee included: the receiver gets this minus the fee'
                          : 'Include the network fee in this amount'}
                      </Text>
                    </Pressable>
                  )}
                  {confirming !== '0' && (
                    <Confirming
                      text={`${formatExact(confirming, unit)} ${waitingText(
                        slowestWaiting(
                          wallet.transactions,
                          wallet.networkHeight,
                        ),
                      )}`}
                    />
                  )}

                  {!transparent && (noteOpen || memo !== '') && (
                    <>
                      <View style={styles.rule} />
                      <Text style={styles.fieldLabel}>PRIVATE NOTE</Text>
                      <TextInput
                        style={styles.noteInput}
                        value={memo}
                        onChangeText={text => setMemo(fitMemo(text))}
                        multiline
                        autoFocus={memo === ''}
                        placeholder="Only the receiver can read this"
                        placeholderTextColor={colors.goldDim}
                        selectionColor={colors.gold}
                      />
                      {MEMO_MAX_BYTES - memoBytes(memo) < 60 && (
                        <Text style={styles.fieldLabel}>
                          {`Room for about ${
                            MEMO_MAX_BYTES - memoBytes(memo)
                          } more letters`}
                        </Text>
                      )}
                    </>
                  )}
                </View>

                {!transparent && !noteOpen && memo === '' && (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={10}
                    onPress={() => setNoteOpen(true)}
                    style={styles.addNote}
                  >
                    <Text style={styles.addNoteText}>+ Add a private note</Text>
                  </Pressable>
                )}

                {nu7Paused && <Text style={styles.error}>{NU7_PAUSED}</Text>}
                {torBlocked && !nu7Paused && (
                  <Text style={styles.error}>
                    Tor is not connected yet. Sending waits until it is, so your
                    internet address stays hidden. Or switch Tor off under
                    Settings › Network.
                  </Text>
                )}
                {error != null && <Text style={styles.error}>{error}</Text>}
              </ScrollView>
              <BrassButton
                label="Review"
                icon="arrowUp"
                onPress={review}
                busy={busy}
                disabled={torBlocked}
              />
              <Pressable
                accessibilityRole="button"
                hitSlop={10}
                onPress={onClose}
                style={styles.quietButton}
              >
                <Text style={styles.quietText}>Cancel</Text>
              </Pressable>
            </>
          )}

          {step.name === 'contacts' && (
            <>
              <ScrollView
                contentContainerStyle={styles.scroll}
                keyboardShouldPersistTaps="handled"
              >
                <SheetHeader title="Contacts" />
                {contacts.length === 0 ? (
                  <Text style={styles.body}>
                    No contacts yet. Type or scan an address on the send screen
                    and save it here, or add contacts in Settings.
                  </Text>
                ) : (
                  <View style={styles.card}>
                    {contacts.map(contact => (
                      <Pressable
                        key={contact.id}
                        accessibilityRole="button"
                        onPress={() => {
                          setAddress(contact.address);
                          setStep({ name: 'form' });
                        }}
                        style={({ pressed }) => [
                          styles.row,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.rowValue}>{contact.name}</Text>
                        <Text style={styles.rowSub}>
                          {shortenAddress(contact.address, 10)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {address.trim() !== '' &&
                  contactName(contacts, address) == null && (
                    <>
                      <Text style={styles.label}>
                        Save {shortenAddress(address.trim(), 8)} as a contact
                      </Text>
                      <TextInput
                        style={styles.input}
                        value={newName}
                        onChangeText={setNewName}
                        placeholder="Name"
                        placeholderTextColor={colors.goldDim}
                        selectionColor={colors.gold}
                      />
                      <View style={styles.gap} />
                      <Button
                        label="Save contact"
                        variant="quiet"
                        busy={busy}
                        disabled={newName.trim() === ''}
                        onPress={saveContact}
                      />
                    </>
                  )}
                {error != null && <Text style={styles.error}>{error}</Text>}
              </ScrollView>
              <Button
                label="Back"
                variant="back"
                onPress={() => {
                  setError(null);
                  setStep({ name: 'form' });
                }}
              />
            </>
          )}

          {step.name === 'scan' && (
            <>
              <SheetHeader
                title="Scan address"
                subtitle="Point the camera at a Zcash QR code."
              />
              <View style={styles.cameraFrame}>
                <Camera
                  style={styles.camera}
                  scanBarcode
                  showFrame={false}
                  onReadCode={event =>
                    onScanned(event.nativeEvent.codeStringValue)
                  }
                />
              </View>
              <Text style={styles.hint}>
                The camera only works on a real phone, not in the simulator.
              </Text>
              <View style={styles.gap} />
              <Button
                label="Cancel"
                variant="back"
                onPress={() => setStep({ name: 'form' })}
              />
            </>
          )}

          {step.name === 'review' && (
            <>
              <ScrollView contentContainerStyle={styles.scroll}>
                <RoomHeader
                  open
                  compact
                  title="Check before sending"
                  subtitle="Nothing has left the lock yet. Once sent, it can't be undone."
                />

                <View style={[plate, styles.receipt]}>
                  <ReceiptRow
                    label="To"
                    value={
                      isOwnAddress(step.review.toAddress)
                        ? 'Yourself'
                        : contactName(contacts, step.review.toAddress) ??
                          'New address'
                    }
                    strong
                  />
                  <Text style={styles.receiptAddress} selectable>
                    {grouped(step.review.toAddress)}
                  </Text>
                  <ReceiptRow
                    label={
                      isOwnAddress(step.review.toAddress)
                        ? 'Arrives at your address'
                        : 'They receive'
                    }
                    value={formatExact(step.review.zatoshi, unit)}
                    strong
                  />
                  <ReceiptRow
                    label="Network fee"
                    value={formatExact(step.review.fee, unit)}
                  />
                  <View style={styles.receiptRule} />
                  <ReceiptRow
                    label="Total sent"
                    value={formatExact(reviewTotal(step.review), unit)}
                    strong
                  />
                  {currency != null && price != null && (
                    <Text style={styles.receiptSub}>
                      ≈ {formatFiat(reviewTotal(step.review), price, currency)}
                    </Text>
                  )}
                  <ReceiptRow
                    label="Stays locked"
                    value={formatExact(
                      remaining(wallet.totalZatoshi, step.review),
                      unit,
                    )}
                    accent
                  />
                  {step.review.memo !== '' && (
                    <>
                      <View style={styles.receiptRule} />
                      <Text style={styles.receiptLabel}>Private note</Text>
                      <Text style={styles.receiptNote} selectable>
                        {step.review.memo}
                      </Text>
                    </>
                  )}
                </View>

                {waiting > 0 && (
                  <Text style={styles.error}>
                    A payment from this phone is still waiting to go out. Check
                    Activity first, so you do not pay twice.
                  </Text>
                )}
                {error != null && <Text style={styles.error}>{error}</Text>}
              </ScrollView>
              {keyNeeded && (
                <Text style={styles.keyHint}>
                  Tapping your key sends it. Check everything above first.
                </Text>
              )}
              <BrassButton
                label={`Send ${formatExact(step.review.zatoshi, unit)}${
                  keyNeeded ? ' with your key' : ''
                }`}
                icon="arrowUp"
                onPress={() => send(step.review)}
                busy={busy}
                disabled={torBlocked}
              />
              <View style={styles.gap} />
              <Button
                label="Change"
                variant="back"
                disabled={busy}
                onPress={() => {
                  setError(null);
                  setStep({ name: 'form' });
                }}
              />
            </>
          )}

          {step.name === 'saved' && (
            <>
              <RoomHeader
                open={false}
                bare
                title="Payment saved"
                subtitle="Made, but not delivered yet."
              />
              <View style={styles.center}>
                <View style={styles.doneLock}>
                  <ZeckyLock open={!closedAgain} size={120} />
                </View>
                <Text style={[styles.error, styles.centerText]}>
                  {step.message}
                </Text>
                <Text style={[styles.body, styles.centerText]}>
                  Activity shows it as “Waiting to send”. Do not send it again.
                  You can close this screen.
                </Text>
                {step.detail != null && (
                  <Text style={[styles.detail, styles.centerText]} selectable>
                    Technical detail: {step.detail}
                  </Text>
                )}
              </View>
              <Button label="Done" onPress={onClose} />
            </>
          )}

          {step.name === 'sent' && (
            <>
              <RoomHeader
                open={false}
                bare
                title="Sent"
                subtitle="The lock closes again."
              />
              <View style={styles.center}>
                <View style={styles.doneLock}>
                  <ZeckyLock open={!closedAgain} size={120} />
                </View>
                <Text style={[styles.body, styles.centerText]}>
                  It shows as confirmed once it is in a block, usually within a
                  few minutes. The rest stays locked.
                </Text>
                <Text style={[styles.hint, styles.centerText]} selectable>
                  Transaction {shortenAddress(step.txId, 12)}
                </Text>
              </View>
              <Button label="Done" onPress={onClose} />
            </>
          )}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function reviewTotal(r: Review): string {
  return (BigInt(r.zatoshi) + BigInt(r.fee)).toString();
}

function remaining(totalZatoshi: string, r: Review): string {
  const left = BigInt(totalZatoshi) - BigInt(reviewTotal(r));
  return (left > 0n ? left : 0n).toString();
}

/** "u1ab cdef …": groups of four, easier to compare by eye. */
function grouped(address: string): string {
  return (address.match(/.{1,4}/g) ?? []).join(' ');
}

/** A receipt line: label, a dotted leader, and the value on the right. */
function ReceiptRow(props: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.receiptRow}>
      <Text style={styles.receiptRowLabel}>{props.label}</Text>
      <View style={styles.leader}>
        <Svg width="100%" height={2}>
          <Line
            x1="0"
            y1="1"
            x2="100%"
            y2="1"
            stroke={colors.textMuted}
            strokeOpacity={0.45}
            strokeWidth={1}
            strokeDasharray="1 4"
            strokeLinecap="round"
          />
        </Svg>
      </View>
      <Text
        selectable
        style={[
          styles.receiptValue,
          props.strong && styles.receiptStrong,
          props.accent && styles.receiptAccent,
        ]}
      >
        {props.value}
      </Text>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  // Sheets reach under the home indicator: the bottom buttons sit higher,
  // clear of the swipe area and easy to reach with a thumb.
  safe: { flex: 1, backgroundColor: colors.ink },
  container: {
    flex: 1,
    backgroundColor: colors.ink,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.md,
    overflow: 'hidden',
  },
  scroll: { paddingBottom: space.lg, paddingTop: space.sm },
  center: { flex: 1, justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  detail: {
    fontFamily: 'Menlo',
    fontSize: 11,
    lineHeight: 16,
    color: colors.textMuted,
    marginTop: space.md,
  },
  noTop: { marginTop: 0, marginBottom: space.md },
  formCard: { paddingVertical: space.md },
  fieldHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 28,
  },
  fieldLabel: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: colors.textMuted,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.gold + '1F',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.sm,
  },
  toInput: {
    fontFamily: 'Menlo',
    fontSize: 14,
    color: colors.text,
    paddingVertical: space.sm,
  },
  contactLine: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.ok,
  },
  warnLine: {
    fontFamily: fonts.sans,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.danger,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginVertical: space.md,
  },
  // A fixed height: iOS sizes a text field once, sometimes before the
  // serif font is ready, and then clips the top of the large digits.
  emptyPlate: { alignItems: 'center', marginBottom: space.md },
  emptyTitle: {
    fontFamily: fonts.serifMedium,
    fontSize: 19,
    color: colors.text,
  },
  emptyText: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.md,
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.goldDim,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  boxOn: { borderColor: colors.gold, backgroundColor: colors.gold + '22' },
  boxTick: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.gold,
  },
  feeText: {
    flex: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
  },
  amountInput: {
    fontFamily: fonts.serifMedium,
    fontSize: 52,
    color: colors.text,
    textAlign: 'center',
    height: 78,
    paddingTop: 8,
    paddingBottom: 0,
    fontVariant: ['tabular-nums'],
  },
  amountFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  maxChip: {
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.gold + '77',
    marginLeft: space.sm,
  },
  maxChipOn: { backgroundColor: colors.gold + '22', borderColor: colors.gold },
  noteInput: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
    minHeight: 44,
    paddingTop: space.sm,
    textAlignVertical: 'top',
  },
  addNote: { alignSelf: 'flex-start', marginTop: space.md, padding: 4 },
  addNoteText: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.gold,
  },
  quietButton: { alignSelf: 'center', paddingVertical: space.sm + 4 },
  quietText: {
    fontFamily: fonts.sansMedium,
    fontSize: 15,
    color: colors.textMuted,
  },
  doneLock: { alignItems: 'center', marginBottom: space.lg },
  receipt: { paddingVertical: space.sm + 4 },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingVertical: 7,
  },
  receiptRowLabel: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
  },
  leader: { flex: 1, marginHorizontal: space.sm, marginBottom: 4 },
  receiptValue: { fontFamily: fonts.sans, fontSize: 14, color: colors.text },
  receiptStrong: { fontFamily: fonts.sansSemiBold },
  receiptAccent: { fontFamily: fonts.sansSemiBold, color: colors.gold },
  receiptAddress: {
    fontFamily: 'Menlo',
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textMuted,
    marginBottom: 6,
  },
  receiptRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginVertical: space.sm,
  },
  receiptSub: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'right',
    marginTop: 2,
  },
  receiptLabel: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
  },
  receiptNote: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    marginTop: 4,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 23,
    color: colors.textMuted,
    marginTop: space.sm,
  },
  label: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.text,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  input: {
    backgroundColor: colors.inkRaised,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.md,
    fontFamily: fonts.sans,
    fontSize: 16,
    color: colors.text,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  labelInRow: { marginTop: 0, marginBottom: 0 },
  unitSwitch: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.gold + '55',
    overflow: 'hidden',
  },
  unitOption: {
    fontFamily: fonts.sansMedium,
    fontSize: 13,
    color: colors.textMuted,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  unitOn: { backgroundColor: colors.gold + '22', color: colors.gold },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: space.md,
  },
  toActions: { flexDirection: 'row', alignItems: 'center' },
  pressed: { opacity: 0.5 },
  scanLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 14,
    color: colors.gold,
    marginLeft: 6,
  },
  cameraFrame: {
    flex: 1,
    marginTop: space.lg,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  camera: { flex: 1 },
  maxLabel: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 13,
    color: colors.gold,
  },
  maxLabelOn: { color: colors.gold },
  multiline: { minHeight: 84, textAlignVertical: 'top', lineHeight: 22 },
  hint: {
    flexShrink: 1,
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
    marginTop: space.xs,
  },
  error: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
    marginTop: space.lg,
  },
  card: {
    backgroundColor: colors.inkRaised,
    borderRadius: 16,
    paddingHorizontal: space.md,
    marginTop: space.lg,
  },
  row: { paddingVertical: space.md },
  rowLabel: {
    fontFamily: fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  rowValue: {
    fontFamily: fonts.sans,
    fontSize: 17,
    color: colors.text,
    marginTop: space.xs,
  },
  rowSub: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
    marginTop: 2,
  },
  rowSmall: { fontSize: 14, lineHeight: 21 },
  rowStrong: { fontFamily: fonts.sansSemiBold, color: colors.gold },
  gap: { height: space.sm },
  keyHint: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginBottom: space.sm,
  },
}));
