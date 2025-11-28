// Utility functions
function kcalOf(item) {
  // Carbs and protein: 4 kcal/g, Fat: 9 kcal/g
  // Note: sugars are already included in carbs, so we don't add them separately
  return (4 * item.carbsPer100g + 4 * item.proteinPer100g + 9 * item.fatPer100g);
}

// Solve using L-BFGS-B style optimization with bound constraints
function optimise(selected, targets, options = {}) {
  const n = selected.length;
  if (n === 0) return null;

  const optimizeCost = options.optimizeCost || false;

  function total(vars) {
    const sum = { carbs: 0, sugars: 0, fat: 0, sat: 0, prot: 0, fib: 0, kcal: 0, cost: 0 };
    for (let i = 0; i < n; i++) {
      const v = vars[i] / 100;
      const it = selected[i];
      sum.carbs += it.carbsPer100g * v;
      sum.sugars += it.sugarsPer100g * v;
      sum.fat += it.fatPer100g * v;
      sum.sat += it.saturatesPer100g * v;
      sum.prot += it.proteinPer100g * v;
      sum.fib += it.fiberPer100g * v;
      sum.kcal += kcalOf(it) * v;
      sum.cost += (it.costPer100g || 0) * v;
    }
    return sum;
  }

  // Calculate objective function - weighted sum of squared errors
  function objective(vars) {
    const s = total(vars);

    const kcalErr = (s.kcal - targets.kcal);
    const protErr = (s.prot - targets.protein);
    const fibErr = (s.fib - targets.fibre);
    const carbErr = (s.carbs - targets.carbs);
    const fatErr = (s.fat - targets.fat);
    const sugErr = (s.sugars - targets.sugars);
    const satErr = (s.sat - targets.saturates);

    // Weights to enforce priority hierarchy
    // Tier 1: MUST hit within 1g
    return 10000000 * kcalErr * kcalErr +    // MUST hit calories
           10000000 * protErr * protErr +    // MUST hit protein
           10000000 * fatErr * fatErr +      // MUST hit fat
           10000000 * carbErr * carbErr +    // MUST hit carbs
           // Tier 2: Nice to have
           1000 * fibErr * fibErr +          // Hit fiber if possible
           10 * sugErr * sugErr +            // Sugars flexible within carbs
           10 * satErr * satErr +            // Saturates flexible within fats
           (optimizeCost ? 0.01 * s.cost : 0);
  }

  // Compute analytical gradient
  function gradient(vars) {
    const s = total(vars);
    const grad = new Array(n).fill(0);

    const kcalErr = (s.kcal - targets.kcal);
    const protErr = (s.prot - targets.protein);
    const fibErr = (s.fib - targets.fibre);
    const carbErr = (s.carbs - targets.carbs);
    const fatErr = (s.fat - targets.fat);
    const sugErr = (s.sugars - targets.sugars);
    const satErr = (s.sat - targets.saturates);

    for (let i = 0; i < n; i++) {
      const food = selected[i];
      const scale = 1 / 100;

      const dKcal = kcalOf(food) * scale;
      const dProt = food.proteinPer100g * scale;
      const dFib = food.fiberPer100g * scale;
      const dCarbs = food.carbsPer100g * scale;
      const dFat = food.fatPer100g * scale;
      const dSug = food.sugarsPer100g * scale;
      const dSat = food.saturatesPer100g * scale;

      grad[i] = 2 * (
        10000000 * kcalErr * dKcal +
        10000000 * protErr * dProt +
        10000000 * fatErr * dFat +
        10000000 * carbErr * dCarbs +
        1000 * fibErr * dFib +
        10 * sugErr * dSug +
        10 * satErr * dSat
      );

      if (optimizeCost) {
        grad[i] += (food.costPer100g || 0) * scale;
      }
    }

    return grad;
  }

  // Projected gradient descent with multiple random restarts
  const debug = options.debug || false;

  let bestX = null;
  let bestObj = Infinity;

  // Try multiple starting points
  const startingPoints = [
    new Array(n).fill(50),
    new Array(n).fill(100),
    new Array(n).fill(10),
    new Array(n).fill(1),
    Array.from({length: n}, () => Math.random() * 100)
  ];

  for (const initialX of startingPoints) {
    let x = [...initialX];

    for (let iter = 0; iter < 20000; iter++) {
    const grad = gradient(x);
    const obj = objective(x);

    if (debug && iter % 100 === 0) {
      const s = total(x);
      console.log(`Iter ${iter}: obj=${obj.toFixed(2)}, kcal=${s.kcal.toFixed(1)}, vars=[${x.map(v => v.toFixed(1)).join(', ')}]`);
    }

    // Simple backtracking line search
    let alpha = 1.0;
    const rho = 0.5;

    // Just find a step that decreases the objective
    let foundStep = false;
    for (let ls = 0; ls < 40; ls++) {
      const newX = [];
      for (let i = 0; i < n; i++) {
        newX[i] = Math.max(0, Math.min(5000, x[i] - alpha * grad[i]));
      }

      const newObj = objective(newX);

      // Accept if we decreased the objective
      if (newObj < obj) {
        x = newX;
        foundStep = true;
        if (debug && iter % 100 === 0) {
          console.log(`  Accepted step with alpha=${alpha.toFixed(6)}, newObj=${newObj.toFixed(2)}`);
        }
        break;
      }

      alpha *= rho;

      if (alpha < 1e-12) {
        break;
      }
    }

    if (!foundStep) {
      // Try very small step
      const eps = 1e-6;
      const newX = [];
      for (let i = 0; i < n; i++) {
        newX[i] = Math.max(0, Math.min(5000, x[i] - eps * grad[i]));
      }
      const newObj = objective(newX);
      if (newObj < obj) {
        x = newX;
      } else {
        // Truly stuck
        if (debug) console.log('Line search failed, stopping at iter ' + iter);
        break;
      }
    }

      // Check convergence every 50 iterations
      if (iter % 50 === 0) {
        const s = total(x);
        const kcalErr = Math.abs(s.kcal - targets.kcal);
        const protErr = Math.abs(s.prot - targets.protein);
        const fatErr = Math.abs(s.fat - targets.fat);
        const carbErr = Math.abs(s.carbs - targets.carbs);

        if (kcalErr < 0.5 && protErr < 0.5 && fatErr < 1 && carbErr < 2) {
          break;
        }
      }
    }

    // Track best solution across all restarts
    const finalObj = objective(x);
    if (finalObj < bestObj) {
      bestObj = finalObj;
      bestX = [...x];
    }
  }

  if (debug) {
    const s = total(bestX);
    console.log(`Final: kcal=${s.kcal.toFixed(1)}, fat=${s.fat.toFixed(1)}, vars=[${bestX.map(v => v.toFixed(1)).join(', ')}]`);
  }

  return { vars: bestX, totals: total(bestX), error: 0 };
}

// DOM elements
const loadBtn = document.getElementById('loadBtn');
const foodList = document.getElementById('foodList');
const optBtn = document.getElementById('optBtn');
const resultDiv = document.getElementById('result');
const selectAllBtn = document.getElementById('selectAll');
const selectNoneBtn = document.getElementById('selectNone');
const optimizeCostCheckbox = document.getElementById('optimizeCost');
const errorDiv = document.getElementById('error');

let allFoods = [];

function showError(message) {
  if (errorDiv) {
    errorDiv.textContent = message;
    errorDiv.style.display = 'block';
  }
}

function hideError() {
  if (errorDiv) {
    errorDiv.style.display = 'none';
  }
}

function renderFoodList(data) {
  foodList.innerHTML = '';

  if (data.length === 0) {
    foodList.innerHTML = '<p style="color: #7f8c8d;">No foods loaded. Paste JSON data above and click "Load Foods".</p>';
    return;
  }

  // Pre-select basic foods for testing
  const preselect = ['Weizenmehl (Type 405)', 'Rapeseed oil', 'Refined sugar', 'Protein powder (vegan, Decathlon)'];

  data.forEach((f, idx) => {
    const div = document.createElement('div');
    div.className = 'food-item';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'f' + idx;
    cb.checked = preselect.includes(f.name);

    const lbl = document.createElement('label');
    lbl.htmlFor = cb.id;
    lbl.textContent = f.name;

    div.appendChild(cb);
    div.appendChild(lbl);
    foodList.appendChild(div);
  });

  const countDiv = document.createElement('div');
  countDiv.className = 'food-count';
  countDiv.textContent = `${data.length} food${data.length !== 1 ? 's' : ''} available`;
  foodList.appendChild(countDiv);
}

function loadFoods() {
  try {
    hideError();
    const txt = document.getElementById("jsonInput").value.trim();
    const userData = txt.length > 0 ? JSON.parse(txt) : [];

    // Validate user data
    if (userData.length > 0 && !Array.isArray(userData)) {
      throw new Error('JSON must be an array of food objects');
    }

    for (const food of userData) {
      if (!food.name) throw new Error('Each food must have a "name" property');
      const requiredFields = ['carbsPer100g', 'sugarsPer100g', 'fatPer100g', 'saturatesPer100g', 'proteinPer100g', 'fiberPer100g'];
      for (const field of requiredFields) {
        if (typeof food[field] !== 'number') {
          throw new Error(`Food "${food.name}" is missing required field: ${field}`);
        }
      }
    }

    allFoods = (window.knownFoods || []).concat(userData);
    renderFoodList(allFoods);
  } catch (e) {
    showError('Error loading foods: ' + e.message);
    allFoods = window.knownFoods || [];
    renderFoodList(allFoods);
  }
}

function getSelectedFoods() {
  const selected = [];
  allFoods.forEach((f, idx) => {
    if (document.getElementById('f' + idx)?.checked) selected.push(f);
  });
  return selected;
}

function getTargets() {
  return {
    carbs: parseFloat(document.getElementById('tCarbs').value),
    sugars: parseFloat(document.getElementById('tSugars').value),
    fat: parseFloat(document.getElementById('tFat').value),
    saturates: parseFloat(document.getElementById('tSaturates').value),
    protein: parseFloat(document.getElementById('tProtein').value),
    fibre: parseFloat(document.getElementById('tFibre').value),
    kcal: parseFloat(document.getElementById('tKcal').value)
  };
}

function formatNumber(num, decimals = 1) {
  return num.toFixed(decimals);
}

function renderResult(selected, result) {
  if (!result) {
    resultDiv.innerHTML = '<div class="error">No foods selected. Please select at least one food item.</div>';
    resultDiv.classList.remove('empty');
    return;
  }

  const targets = getTargets();

  let html = '<div class="result-header">Optimized Daily Meal Plan</div>';

  html += '<div class="result-foods">';
  html += '<h3>Portions:</h3>';
  selected.forEach((f, i) => {
    const grams = result.vars[i];
    const cost = (f.costPer100g || 0) * (grams / 100);
    html += `<div class="result-food">`;
    html += `<span class="name">${f.name}</span>`;
    html += `<span><span class="amount">${formatNumber(grams)} g</span>`;
    if (f.costPer100g) {
      html += `<span class="cost">€${formatNumber(cost, 2)}</span>`;
    }
    html += `</span></div>`;
  });
  html += '</div>';

  html += '<div class="result-totals">';
  html += '<h3>Nutritional Totals:</h3>';
  html += '<div class="totals-grid">';

  const totals = result.totals;
  const nutrients = [
    { label: 'Calories', value: totals.kcal, target: targets.kcal, unit: 'kcal' },
    { label: 'Carbs', value: totals.carbs, target: targets.carbs, unit: 'g' },
    { label: 'Sugars', value: totals.sugars, target: targets.sugars, unit: 'g' },
    { label: 'Fat', value: totals.fat, target: targets.fat, unit: 'g' },
    { label: 'Saturates', value: totals.sat, target: targets.saturates, unit: 'g' },
    { label: 'Protein', value: totals.prot, target: targets.protein, unit: 'g' },
    { label: 'Fibre', value: totals.fib, target: targets.fibre, unit: 'g' }
  ];

  nutrients.forEach(n => {
    const diff = n.value - n.target;
    const diffPct = (diff / n.target * 100);
    const isOff = Math.abs(diffPct) > 10;
    html += `<div class="total-item ${isOff ? 'highlight' : ''}">`;
    html += `<span class="label">${n.label}:</span>`;
    html += `<span class="value">${formatNumber(n.value)} ${n.unit} `;
    html += `(${diffPct > 0 ? '+' : ''}${formatNumber(diffPct, 0)}%)</span>`;
    html += `</div>`;
  });

  html += '</div>';

  if (totals.cost > 0) {
    html += `<div class="total-cost">Total Cost: €${formatNumber(totals.cost, 2)} per day</div>`;
  }

  html += '</div>';

  resultDiv.innerHTML = html;
  resultDiv.classList.remove('empty');
}

function runOptimization() {
  try {
    hideError();
    const selected = getSelectedFoods();

    if (selected.length === 0) {
      renderResult(null, null);
      return;
    }

    const targets = getTargets();

    // Validate targets
    for (const [key, value] of Object.entries(targets)) {
      if (isNaN(value) || value < 0) {
        throw new Error(`Invalid target value for ${key}: ${value}`);
      }
    }

    // Show loading state
    optBtn.disabled = true;
    optBtn.innerHTML = '<span class="spinner"></span>Optimizing...';

    // Run optimization in next tick to allow UI to update
    setTimeout(() => {
      const options = {
        optimizeCost: optimizeCostCheckbox?.checked || false,
        maxIterations: 5000
      };

      const result = optimise(selected, targets, options);
      renderResult(selected, result);

      optBtn.disabled = false;
      optBtn.textContent = 'Optimize';
    }, 10);

  } catch (e) {
    showError('Error during optimization: ' + e.message);
    optBtn.disabled = false;
    optBtn.textContent = 'Optimize';
  }
}

// Event listeners
loadBtn.onclick = loadFoods;
optBtn.onclick = runOptimization;

if (selectAllBtn) {
  selectAllBtn.onclick = () => {
    allFoods.forEach((f, idx) => {
      const cb = document.getElementById('f' + idx);
      if (cb) cb.checked = true;
    });
  };
}

if (selectNoneBtn) {
  selectNoneBtn.onclick = () => {
    allFoods.forEach((f, idx) => {
      const cb = document.getElementById('f' + idx);
      if (cb) cb.checked = false;
    });
  };
}

// Load foods on page load
document.addEventListener('DOMContentLoaded', loadFoods);
