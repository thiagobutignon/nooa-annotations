/**
 * @nooa
 * Function: sum(a: int, b: int): int
 * Description: Soma dois inteiros pequenos.
 * Tests:
 *   case(1, 1).expect(2)
 *   case(-3, 3).expect(0), case(0, -2).expect(-2)
 * TLC: sum
 * Origin: ai
 * Alternatives: Operador nativo ou aritmética de precisão arbitrária.
 * Reason: O operador + é suficiente para os pequenos inteiros deste domínio.
 */
export const sum = (a: number, b: number): number => a + b
