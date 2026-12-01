// Contas com dinheiro SEMPRE em centavos inteiros (nunca em float).
// Em float, 0.1 + 0.2 = 0.30000000000000004. Em centavos: 10 + 20 = 30.

// Aceita número, texto ("12.34") ou o Decimal do Prisma.
export const toCents = (value) => Math.round(Number(value.toString()) * 100);

export const fromCents = (cents) => (cents / 100).toFixed(2);

// Status do pagamento a partir dos totais (tudo em centavos):
//  - nada recebido ................................ Pendente
//  - recebeu e depois devolveu tudo ............... Estornado
//  - saldo líquido >= valor devido ................ Pago
//  - qualquer outro valor recebido ................ Parcial
// Um atendimento de valor zero nasce Pago (não há o que cobrar).
export function computePaymentStatus({ dueCents, receivedCents, refundedCents }) {
  if (dueCents === 0) return 'PAID';
  if (receivedCents === 0) return 'PENDING';
  const netCents = receivedCents - refundedCents;
  if (refundedCents > 0 && netCents === 0) return 'REFUNDED';
  if (netCents >= dueCents) return 'PAID';
  return 'PARTIAL';
}

// Regras de um novo lançamento. Retorna a mensagem de erro ou null se estiver tudo certo.
//  - recebimento: não pode passar do que falta receber (evita cobrar a mais);
//  - estorno: não pode passar do que foi efetivamente recebido (saldo líquido).
export function checkEntry({ type, amountCents, dueCents, netCents }) {
  if (!(amountCents > 0)) return 'O valor deve ser maior que zero';
  if (type === 'RECEIPT' && netCents + amountCents > dueCents) {
    return 'O valor ultrapassa o que falta receber deste atendimento';
  }
  if (type === 'REFUND' && amountCents > netCents) {
    return 'O estorno é maior que o valor recebido';
  }
  return null;
}
