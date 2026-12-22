import { parsePhoneNumberFromString } from 'libphonenumber-js/max'

/**
 * @nooa
 * Function: distance(a: int, b: int): int
 * Description: Calcula a distância entre dois inteiros na reta numérica.
 * Tests:
 *   case(2, 2).expect(0)
 *   case(-3, 2).expect(5)
 *   case(2, -3).expect(5)
 *   case(-4, -1).expect(3)
 * TLA+/TLC: models/Distance.tla [-4..4]
 * Origin: ai
 * Alternatives: Math.abs ou subtrair o menor inteiro do maior.
 * Reason: Math.abs expressa a distância diretamente. O modelo usa uma comparação independente para escolher a ordem da subtração.
 */
export const distance = (a: number, b: number): number => Math.abs(a - b)

/**
 * @nooa
 * Function: normalizeUSPhone(input: string): string
 * Description: Converte um telefone dos EUA para E.164. Retorna uma string vazia para entradas inválidas, de outros países ou com ramal.
 * Tests:
 *   case("(213) 373-4253").expect("+12133734253")
 *   case("+1 213 373 4253").expect("+12133734253")
 *   case("+1 416 555 0123").expect("")
 *   case("213-373-4253 ext. 42").expect("")
 *   case("Ligue para 213-373-4253").expect("")
 *   case("123").expect("")
 * TLA+/TLC: none
 * Origin: library libphonenumber-js/max
 * Alternatives: Remover caracteres com uma regex ou usar os metadados de libphonenumber-js.
 * Reason: O DDI +1 também atende o Canadá. A biblioteca distingue os países e permite rejeitar ramais sem perder informação silenciosamente.
 * Source: https://github.com/catamphetamine/libphonenumber-js
 */
export function normalizeUSPhone(input: string): string {
  const phone = parsePhoneNumberFromString(input, { defaultCountry: 'US', extract: false })
  if (phone?.country !== 'US' || phone.ext || !phone.isValid()) return ''
  return phone.number
}
