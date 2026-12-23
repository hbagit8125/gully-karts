/** Picks the address friends most likely need: the hotspot's, not one made up by a virtual machine. */
export interface Adapter { name: string; address: string }

const VIRTUAL = /docker|veth|^br-|vethernet|vmnet|vmware|virtualbox|vboxnet|wsl|utun|tun\d|tailscale|zerotier|hamachi/i;
// Phones hand these out: iPhone, Android, then a Windows hotspot.
const HOTSPOT = [/^172\.20\.10\./, /^192\.168\.43\./, /^192\.168\.137\./];

const score = ({ name, address }: Adapter) =>
  (VIRTUAL.test(name) || address.startsWith('192.168.56.') || address.startsWith('169.254.') ? -10 : 0)
  + (HOTSPOT.some((h) => h.test(address)) ? 3 : address.startsWith('192.168.') ? 2 : address.startsWith('10.') ? 1 : 0);

export const rank = (list: Adapter[]) => list.map((a) => ({ a, s: score(a) })).sort((x, y) => y.s - x.s).map((x) => x.a);
