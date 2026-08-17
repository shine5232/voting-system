const WEIGHTED_GROUP_MODE = 'weighted_group';

const LEGACY_DEFAULT_WEIGHTS = {
  expert: 0.5,
  guest: 0.3,
  shareholder: 0.2
};

function isWeightedGroupMode(mode) {
  return mode === WEIGHTED_GROUP_MODE;
}

function parseGroupWeights(rule) {
  const weights = {};
  const raw = rule?.group_weights_json || rule?.groupWeightsJson || rule?.groupWeights;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [roleCode, value] of Object.entries(parsed)) {
          const numeric = Number(value);
          if (roleCode && Number.isFinite(numeric) && numeric >= 0) {
            weights[roleCode] = numeric;
          }
        }
      }
    } catch (err) {}
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [roleCode, value] of Object.entries(raw)) {
      const numeric = Number(value);
      if (roleCode && Number.isFinite(numeric) && numeric >= 0) {
        weights[roleCode] = numeric;
      }
    }
  }

  if (!Object.keys(weights).length) {
    weights.expert = Number(rule?.group_weight_expert ?? LEGACY_DEFAULT_WEIGHTS.expert);
    weights.guest = Number(rule?.group_weight_guest ?? LEGACY_DEFAULT_WEIGHTS.guest);
    weights.shareholder = Number(rule?.group_weight_shareholder ?? LEGACY_DEFAULT_WEIGHTS.shareholder);
  }

  return weights;
}

function getGroupWeight(rule, roleCode) {
  const weights = parseGroupWeights(rule);
  const value = Number(weights[roleCode]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function buildWeightedGroups(rule, roles = []) {
  const weights = parseGroupWeights(rule);
  return roles.map((role) => ({
    roleCode: role.role_code,
    roleName: role.role_name,
    defaultQuota: Number(role.default_quota || 0),
    weight: Number(weights[role.role_code] || 0)
  }));
}

function getSingleEntryMaxRatio(rule) {
  const ratio = Number(rule?.single_entry_max_ratio ?? rule?.singleEntryMaxRatio);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 0.2;
}

function getSingleEntryMaxVotes(quota, rule) {
  return Math.floor(Number(quota || 0) * getSingleEntryMaxRatio(rule));
}

module.exports = {
  WEIGHTED_GROUP_MODE,
  LEGACY_DEFAULT_WEIGHTS,
  isWeightedGroupMode,
  parseGroupWeights,
  buildWeightedGroups,
  getGroupWeight,
  getSingleEntryMaxRatio,
  getSingleEntryMaxVotes
};
