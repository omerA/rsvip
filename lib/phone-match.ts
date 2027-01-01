// Israeli guests sometimes include the national trunk prefix (972 + 0...) and sometimes omit it.
// Twilio removes that prefix. Use this only to compare numbers; stored numbers remain unchanged.
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  return digits.replace(/^9720(?=\d)/, "972")
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  return "•••• " + digits.slice(-4)
}
