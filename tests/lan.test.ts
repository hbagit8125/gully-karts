import { expect, it } from 'vitest';
import { rank } from '../server/addresses';

const first = (...l: [string, string][]) => rank(l.map(([name, address]) => ({ name, address })))[0].address;

it('the laptop shows the hotspot address first, whatever else is installed', () => {
  expect(first(['VirtualBox Host-Only Network', '192.168.56.1'], ['Wi-Fi', '172.20.10.2'])).toBe('172.20.10.2');
  expect(first(['Ethernet', '192.168.1.20'], ['Wi-Fi', '172.20.10.3'])).toBe('172.20.10.3');
  expect(first(['vEthernet (WSL)', '172.28.64.1'], ['Wi-Fi', '10.42.0.17'])).toBe('10.42.0.17');
  expect(first(['docker0', '172.17.0.1'], ['wlan0', '192.168.43.120'])).toBe('192.168.43.120');
  expect(first(['utun4', '10.8.0.2'], ['en0', '192.168.0.12'])).toBe('192.168.0.12');
  expect(first(['docker0', '172.17.0.1'])).toBe('172.17.0.1');
});
