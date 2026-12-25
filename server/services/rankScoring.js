function buildRankScores(scores, configuredScores) {
  const overrides = JSON.parse(configuredScores || '{}');
  const ranked = [...scores.entries()]
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1]);
  const results = new Map();
  let rank = 0;
  ranked.forEach(([id, score], index) => {
    if (index === 0 || score !== ranked[index - 1][1]) rank += 1;
    results.set(id, { rank, points: overrides[rank] ?? scores.size - rank + 1 });
  });
  return results;
}

module.exports = { buildRankScores };
