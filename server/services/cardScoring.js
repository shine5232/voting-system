const { buildRankScores } = require('./rankScoring');

function buildCardScores(entries, rule) {
  const scores = new Map(entries.map(({ id, card_count }) => [
    id, { cardCount: Number(card_count || 0), cardRank: null, cardScore: 0 }
  ]));
  if (Number(rule?.cards_enabled) !== 1) return scores;

  if (rule.card_score_type === 'exchange') {
    for (const score of scores.values()) {
      score.cardScore = score.cardCount * Number(rule.card_score_per_card ?? 1);
    }
    return scores;
  }

  const counts = new Map(entries.map(({ id }) => [id, scores.get(id).cardCount]));
  for (const [id, { rank, points }] of buildRankScores(counts, rule.card_rank_scores)) {
    const score = scores.get(id);
    score.cardRank = rank;
    score.cardScore = points;
  }
  return scores;
}

module.exports = { buildCardScores };
