/**
 * @nooa
 * Function: loginStep(state: string, event: string): string
 * Description: Três falhas bloqueiam o acesso até o fim da espera. Sair ou expirar encerra a sessão.
 * Tests:
 *   case("ready", "valid").expect("active")
 *   case("ready", "invalid").expect("retry")
 *   case("retry", "invalid").expect("last")
 *   case("last", "invalid").expect("blocked")
 *   case("blocked", "valid").expect("blocked")
 *   case("blocked", "timeout").expect("ready")
 *   case("active", "logout").expect("ready")
 *   case("active", "timeout").expect("ready")
 * TLC: login
 * Origin: ai
 * Alternatives: Redutor puro ou XState.
 * Reason: Cinco estados e quatro eventos bastam para esta política. O servidor controla o relógio e a verificação de senha.
 */
export function loginStep(state: string, event: string): string {
  if (event === 'timeout') return 'ready'
  if (state === 'active') return event === 'logout' ? 'ready' : state
  if (state === 'blocked') return state
  if (event === 'valid') return 'active'
  if (event !== 'invalid') return state
  return state === 'ready' ? 'retry' : state === 'retry' ? 'last' : 'blocked'
}
