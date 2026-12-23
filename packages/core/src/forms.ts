/**
 * What the website and the app check before sending a form, so both refuse the
 * same things in the same words and nobody waits for the server to say so.
 * The server checks all of it again; these only have to agree with it.
 */

/** States and union territories, for the State list on an address. */
export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
  'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir',
  'Ladakh', 'Lakshadweep', 'Puducherry',
] as const

export interface AddressForm {
  label?: string
  recipientName: string
  line1: string
  line2?: string
  city: string
  state: string
  pincode: string
  phone?: string
}

/**
 * The first thing wrong with an address, or null (TG-388, TG-389).
 *
 * Names and streets are not checked for "special characters": "Sector 21",
 * "José", a Tamil name and "Flat 4 – Block B" are all real addresses.
 */
export function addressProblem(a: AddressForm): string | null {
  const long = (v: string | undefined, max: number) => (v ?? '').trim().length > max
  if (long(a.label, 40)) return 'Keep the label under 40 characters.'
  if (!a.recipientName.trim()) return 'Add the name of the person receiving it.'
  if (long(a.recipientName, 120)) return 'Keep the name under 120 characters.'
  if (!a.line1.trim()) return 'Add the house or flat and the street.'
  if (long(a.line1, 200) || long(a.line2, 200)) return 'Keep each address line under 200 characters.'
  if (!a.city.trim()) return 'Add the city.'
  if (long(a.city, 100)) return 'Keep the city under 100 characters.'
  if (!a.state.trim()) return 'Choose the state.'
  const pin = a.pincode.replace(/\s/g, '')
  if (!pin) return 'Add the PIN code.'
  if (!/^[1-9][0-9]{5}$/.test(pin)) return 'A PIN code is 6 digits and does not start with 0.'
  const phone = (a.phone ?? '').replace(/[\s().-]/g, '')
  if (phone && !/^(0*[6-9]\d{9}|0*91[6-9]\d{9}|\+91[6-9]\d{9}|\+(?!91)[1-9]\d{7,14})$/.test(phone)) {
    return 'Enter a 10-digit mobile number, or the number with its country code (+...).'
  }
  return null
}

export interface PayoutForm {
  method: string
  accountHolderName: string
  upiVpa: string
  accountNumber: string
  ifsc: string
}

/**
 * The first thing wrong with a payout account, or null (TG-399). Asked before
 * the code is sent: a code spent on a mistyped UPI id has to be sent again.
 * `keepsSaved` is true when a blank account number means "the one on file".
 */
export function payoutProblem(f: PayoutForm, keepsSaved: boolean): string | null {
  const name = f.accountHolderName.trim()
  if (!name) return "Enter the account holder's name."
  if (name.length > 120) return "Keep the account holder's name under 120 characters."
  if (f.method === 'upi') {
    return /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(f.upiVpa.trim())
      ? null : 'That UPI id does not look right. It looks like name@bank.'
  }
  const account = f.accountNumber.replace(/\s/g, '')
  if (!account && !keepsSaved) return 'Enter the account number.'
  if (account && !/^[0-9]{9,18}$/.test(account)) return 'That account number does not look right. It is 9 to 18 digits.'
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f.ifsc.trim().toUpperCase())) return 'That IFSC does not look right. It is 11 characters, like HDFC0001234.'
  return null
}

/** Heavier than any camera parcel; it catches grams typed as kilograms (TG-392). */
export const MAX_PARCEL_KG = 100

/** What is wrong with an optional parcel weight typed in kilograms, or null. */
export function parcelWeightProblem(kg: string): string | null {
  if (!kg.trim()) return null
  const n = Number(kg)
  if (!Number.isFinite(n) || Math.round(n * 1000) <= 0) return 'The weight has to be a number of kilograms, like 1.5.'
  if (n > MAX_PARCEL_KG) return `Check the weight: it is in kilograms, and we can take up to ${MAX_PARCEL_KG} kg.`
  return null
}

/** The day in India (YYYY-MM-DD) that a moment falls on; today when none is given. */
export function istDay(at: string | number | Date = Date.now()): string {
  return new Date(new Date(at).getTime() + 330 * 60_000).toISOString().slice(0, 10)
}
