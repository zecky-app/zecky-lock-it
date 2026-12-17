import React, { useCallback, useEffect, useState } from 'react';
import { NativeModules, Pressable, Switch, Text, View } from 'react-native';
import { fonts, makeStyles, space, useColors } from '../theme';

// Where the sync time goes (every build: shown in debug builds, and in others
// after five taps on the version in Settings › About; in memory only), and,
// in debug builds only, a switch that makes the server check treat the server
// as reporting NU8, to see the safety net work.

interface Timings {
  since: number;
  steps: { name: string; seconds: number; count: number }[];
  failures: Record<string, number>;
  runs: { startedAfter: number; seconds: number; from: number; to: number }[];
}

const s1 = (v: number) => `${v.toFixed(1)} s`;
const n = (v: number) => v.toLocaleString('en-US');

export function DevSyncPanel() {
  const colors = useColors();
  const styles = useStyles();
  const [timings, setTimings] = useState<Timings | null>(null);
  const [fakeNu8, setFakeNu8] = useState(false);

  const read = useCallback(async (reset = false) => {
    const native = NativeModules.RNZcash;
    if (typeof native?.debugSyncTimings !== 'function') return;
    try {
      setTimings(await native.debugSyncTimings(reset));
      if (reset) setTimings(await native.debugSyncTimings(false));
    } catch {
      setTimings(null);
    }
  }, []);

  useEffect(() => {
    read();
    const t = setInterval(() => read(), 2000);
    return () => clearInterval(t);
  }, [read]);

  const toggleFake = (on: boolean) => {
    setFakeNu8(on);
    NativeModules.RNZcash?.debugFakeNu8?.(on).catch(() => {});
  };

  const steps = [...(timings?.steps ?? [])].sort((a, b) => b.seconds - a.seconds);
  const failures = Object.entries(timings?.failures ?? {});

  return (
    <View>
      <Text style={styles.section}>
        {__DEV__ ? 'Developer (debug build only)' : 'Sync timing'}
      </Text>
      {__DEV__ && (
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.label}>Pretend the server reports NU8</Text>
          <Switch
            value={fakeNu8}
            onValueChange={toggleFake}
            trackColor={{ true: colors.gold, false: colors.line }}
            ios_backgroundColor={colors.line}
          />
        </View>
        <Text style={styles.small}>
          Takes effect at the next server check (within about 30 s). Then Send
          and Lock in should show the NU8 message, and syncing should go on.
        </Text>
      </View>
      )}

      <View style={styles.card}>
        <Text style={styles.label}>
          Sync timing, {timings ? `last ${s1(timings.since)}` : 'not available'}
        </Text>
        {timings?.runs.map((r, i) => (
          <Text key={`r${i}`} style={styles.mono}>
            {`run at +${s1(r.startedAfter)}: ${s1(r.seconds)}, ${n(
              Math.max(0, r.to - r.from),
            )} blocks (${n(r.from)} → ${n(r.to)})`}
          </Text>
        ))}
        {steps.map(st => (
          <Text key={st.name} style={styles.mono}>
            {`${st.name}: ${s1(st.seconds)} in ${st.count}×`}
          </Text>
        ))}
        {failures.map(([name, count]) => (
          <Text key={`f${name}`} style={styles.mono}>
            {`failed in ${name}: ${count}×`}
          </Text>
        ))}
        <Pressable onPress={() => read(true)} accessibilityRole="button">
          <Text style={styles.link}>Reset timing</Text>
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  section: {
    fontFamily: fonts.sansSemiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginTop: space.lg,
    marginBottom: space.xs,
  },
  card: {
    backgroundColor: colors.inkRaised,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: space.md,
    marginBottom: space.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: { fontFamily: fonts.sans, fontSize: 15, color: colors.text, flex: 1 },
  small: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.textMuted,
    marginTop: space.xs,
  },
  mono: {
    fontFamily: 'Menlo',
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 4,
  },
  link: { fontFamily: fonts.sans, fontSize: 14, color: colors.gold, marginTop: space.sm },
}));
