/**
 * The name of the copy kept when a person chooses "Keep both". It names the
 * device the copy came from (such as "Chrome on Windows"), because "this
 * device" means the wrong machine when the copy is read on the other one.
 * "Atlantis Rising (laptop)" becomes "Atlantis Rising, copy from laptop".
 */
export function copyName(name: string, device?: string): string {
  const from = device?.trim();
  const match = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(name);
  const result = from ? `${name}, copy from ${from}` : match ? `${match[1]}, copy from ${match[2].trim()}` : `${name}, copy from another device`;
  return result.slice(0, 200);
}
