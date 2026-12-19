/** The name of the copy kept when a person chooses "Keep both": "Atlantis Rising (laptop)" becomes "Atlantis Rising, copy from laptop". */
export function copyName(name: string): string {
  const match = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(name);
  const result = match ? `${match[1]}, copy from ${match[2].trim()}` : `${name}, copy from this device`;
  return result.slice(0, 200);
}
