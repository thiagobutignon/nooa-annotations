import { parsePhoneNumberFromString } from 'libphonenumber-js/max'

/**
 * @nooa
 * Function: isUSPhone(input: string): boolean
 * Description: Aceita números do plano dos EUA, sem confirmar se a linha existe.
 * Tests:
 *   case("(213) 373-4253").expect(true)
 *   case("+1 213 373 4253").expect(true)
 *   case("+1 416 555 0123").expect(false)
 *   case("call (213) 373-4253").expect(false)
 *   case("123").expect(false)
 * TLA+/TLC: none
 * Origin: library libphonenumber-js/max
 * Alternatives: Regex local, google-libphonenumber ou libphonenumber-js.
 * Reason: Metadados por país distinguem Canadá e EUA mesmo com o mesmo DDI. O conjunto max prioriza precisão sobre tamanho.
 * Source: https://github.com/catamphetamine/libphonenumber-js
 */
export function isUSPhone(input: string): boolean {
  const phone = parsePhoneNumberFromString(input, { defaultCountry: 'US', extract: false })
  return phone?.country === 'US' && phone.isValid()
}
