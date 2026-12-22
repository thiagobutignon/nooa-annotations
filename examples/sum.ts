/**
 * @nooa
 * Function: sum(a: int, b: int): int
 * Description: Soma dois inteiros.
 * Tests:
 *   case(1, 1).expect(2)
 *   case(-3, 3).expect(0)
 *   case(0, -2).expect(-2)
 * TLA+/TLC: models/Sum.tla [-3..3]
 * Origin: ai
 * Alternatives: Operador nativo ou uma biblioteca de precisão arbitrária.
 * Reason: O operador + é suficiente para os pequenos inteiros deste domínio.
 */
export const sum = (a: number, b: number): number => a + b
