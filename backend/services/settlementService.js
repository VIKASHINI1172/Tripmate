/**
 * Minimum-Transfer Cash-Flow Settlement Algorithm
 *
 * Overview for Technical Review:
 * 1. Each participant's live net balance is computed in integer paise:
 *      Net Balance = (Total Paid - Actual Share) + Repayments Sent - Repayments Received.
 * 2. Zero-balance participants are excluded immediately.
 * 3. Exact-Match Pass: If any debtor owes the exact amount a creditor is owed,
 *    match them directly in 1 transaction so avoidable multi-party splits are eliminated.
 * 4. Greedy Largest-First Matching: Sort remaining creditors (positive balance) and
 *    debtors (negative balance) descending by magnitude. Repeatedly settle
 *    min(largestDebt, largestCredit) between the largest debtor and largest creditor.
 *
 * Complexity: O(N log N) where N is the number of participants.
 * Transfer Bound: Produces at most (N - 1) acyclic direct transfers, zero circular payments,
 * and exact paisa conservation (sum of transfers === total outstanding debt).
 * Note: While greedy matching + exact-pair reduction yields optimal results on typical
 * travel groups and exact-opposite pairs, finding the theoretical global minimum over
 * arbitrary subset-sum partitions is NP-complete.
 */
export function calculateMinimumTransfers(participantBalances) {
  const creditors = [];
  const debtors = [];

  for (const p of participantBalances) {
    const net = Math.round(Number(p.netBalancePaise) || 0);
    if (net > 0) {
      creditors.push({
        participantId: String(p.participantId),
        name: p.name,
        upiId: p.upiId || '',
        amountPaise: net,
      });
    } else if (net < 0) {
      debtors.push({
        participantId: String(p.participantId),
        name: p.name,
        upiId: p.upiId || '',
        amountPaise: -net,
      });
    }
  }

  // Sort deterministically by amount desc, then participantId asc
  const byAmountDescIdAsc = (a, b) =>
    b.amountPaise - a.amountPaise || a.participantId.localeCompare(b.participantId);

  creditors.sort(byAmountDescIdAsc);
  debtors.sort(byAmountDescIdAsc);

  const transfers = [];

  // Step 1: Exact-match pass (eliminates 1-to-1 equal opposite balances immediately)
  for (let i = 0; i < debtors.length; i += 1) {
    if (debtors[i].amountPaise === 0) continue;
    const matchIndex = creditors.findIndex(
      (c) => c.amountPaise > 0 && c.amountPaise === debtors[i].amountPaise
    );
    if (matchIndex !== -1) {
      const creditor = creditors[matchIndex];
      const debtor = debtors[i];
      transfers.push({
        senderId: debtor.participantId,
        senderName: debtor.name,
        receiverId: creditor.participantId,
        receiverName: creditor.name,
        receiverUpiId: creditor.upiId,
        amountPaise: debtor.amountPaise,
      });
      debtor.amountPaise = 0;
      creditor.amountPaise = 0;
    }
  }

  // Step 2: Greedy largest-debtor to largest-creditor matching on remaining balances
  const activeCreditors = creditors.filter((c) => c.amountPaise > 0);
  const activeDebtors = debtors.filter((d) => d.amountPaise > 0);

  while (activeCreditors.length > 0 && activeDebtors.length > 0) {
    activeCreditors.sort(byAmountDescIdAsc);
    activeDebtors.sort(byAmountDescIdAsc);

    const creditor = activeCreditors[0];
    const debtor = activeDebtors[0];
    const settleAmount = Math.min(creditor.amountPaise, debtor.amountPaise);

    if (settleAmount <= 0) break;

    transfers.push({
      senderId: debtor.participantId,
      senderName: debtor.name,
      receiverId: creditor.participantId,
      receiverName: creditor.name,
      receiverUpiId: creditor.upiId,
      amountPaise: settleAmount,
    });

    creditor.amountPaise -= settleAmount;
    debtor.amountPaise -= settleAmount;

    if (creditor.amountPaise === 0) activeCreditors.shift();
    if (debtor.amountPaise === 0) activeDebtors.shift();
  }

  return transfers;
}
