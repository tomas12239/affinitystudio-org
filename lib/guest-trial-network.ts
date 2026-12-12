// IPv6 privacy addresses rotate their interface ID while retaining the network prefix.
export function trialNetwork(ip: string): string | null {
  try {
    if (!ip.includes(':')) {
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
      const octets = ip.split('.').map(Number);
      return octets.every((value) => value <= 255) ? octets.join('.') : null;
    }
    const host = new URL('http://[' + ip + ']/').hostname.slice(1, -1);
    const [before, after = ''] = host.split('::');
    const left = before ? before.split(':') : [];
    const right = after ? after.split(':') : [];
    const expanded = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
    return expanded.slice(0, 4).join(':') + '::/64';
  } catch {
    return null;
  }
}
