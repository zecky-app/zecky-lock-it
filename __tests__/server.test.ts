jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Settings: {},
}));
import { sortContacts } from '../src/lib/contacts';
import {
  defaultServerName,
  isHomeNode,
  parseSavedServers,
  parseServer,
  serverLabel,
} from '../src/lib/server';

jest.mock('react-native-keychain', () => ({}));

test('parses server addresses', () => {
  expect(parseServer('zec.rocks')).toEqual({ host: 'zec.rocks', port: 443 });
  expect(parseServer(' https://EU.zec.rocks:443/ ')).toEqual({
    host: 'eu.zec.rocks',
    port: 443,
  });
  expect(parseServer('my-node.example:9067')).toEqual({
    host: 'my-node.example',
    port: 9067,
  });
  expect(serverLabel({ host: 'a.b', port: 1 })).toBe('a.b:1');
  for (const bad of ['', 'has space.com', 'host:99999', 'host:0', '-bad.com']) {
    expect(parseServer(bad)).toBeNull();
  }
});

test('contacts sort by name, ignoring case', () => {
  const list = sortContacts([
    { id: '1', name: 'bob', address: 'b' },
    { id: '2', name: 'Alice', address: 'a' },
  ]);
  expect(list.map(c => c.name)).toEqual(['Alice', 'bob']);
});

test('recognises a home node by its private address', () => {
  for (const host of [
    '192.168.1.20',
    '10.0.0.5',
    '172.16.0.1',
    '172.31.255.255',
    '100.101.102.103',
    '127.0.0.1',
  ]) {
    expect(isHomeNode({ host, port: 8137 })).toBe(true);
  }
  for (const host of [
    'zec.rocks',
    '172.32.0.1',
    '100.128.0.1',
    '8.8.8.8',
    '192.169.1.1',
    '300.1.1.1',
    '192.168.1',
  ]) {
    expect(isHomeNode({ host, port: 443 })).toBe(false);
  }
});

test('names a saved server Rock it by default when it is a home node', () => {
  expect(defaultServerName({ host: '192.168.1.20', port: 8137 })).toBe(
    'Rock it',
  );
  expect(defaultServerName({ host: 'my-node.example', port: 9067 })).toBe(
    'my-node.example',
  );
});

test('reads saved servers and drops malformed ones', () => {
  const raw = JSON.stringify([
    { name: ' Rock it at home ', address: '192.168.1.20:8137' },
    { name: '', address: '100.101.102.103:8137' },
    { name: 'Duplicate', address: '192.168.1.20:8137' },
    { name: 'Bad', address: 'not a host' },
    { name: 42, address: 'zec.rocks' },
    'nonsense',
  ]);
  expect(parseSavedServers(raw)).toEqual([
    {
      host: '192.168.1.20',
      port: 8137,
      name: 'Rock it at home',
      own: false,
    },
    { host: '100.101.102.103', port: 8137, name: 'Rock it', own: false },
  ]);
  expect(parseSavedServers('not json')).toEqual([]);
  expect(parseSavedServers(undefined)).toEqual([]);
});

test('reads the Rock it wallet server QR (Tailscale HTTPS address)', () => {
  expect(parseServer('https://rockit.tail1234.ts.net:9067')).toEqual({
    host: 'rockit.tail1234.ts.net',
    port: 9067,
  });
  expect(parseServer('zcash:u1abc')).toBeNull();
});

test('a home-node address with leading zeros is not private (C-27)', () => {
  for (const host of ['010.0.0.1', '172.016.0.1', '192.168.01.1', '00.0.0.0']) {
    expect(isHomeNode({ host, port: 443 })).toBe(false);
  }
  expect(isHomeNode({ host: '10.0.0.1', port: 443 })).toBe(true);
  expect(isHomeNode({ host: '192.168.0.10', port: 443 })).toBe(true);
});

describe('looksSwapped (Add server)', () => {
  const { looksSwapped } = require('../src/lib/server');
  it('an address in the name field and a word or nothing in the address field', () => {
    expect(looksSwapped('192.168.1.20:8137', 'Rock it')).toBe(true);
    expect(looksSwapped('zec.example.com', '')).toBe(true);
  });
  it('the right way round, or two names, is not swapped', () => {
    expect(looksSwapped('Rock it at home', '192.168.1.20:8137')).toBe(false);
    expect(looksSwapped('Home', 'Rockit')).toBe(false);
    expect(looksSwapped('', '')).toBe(false);
  });
  it('an address in both fields is left alone', () => {
    expect(looksSwapped('zec.example.com', 'zec.example.org:443')).toBe(false);
  });
});
