// Utility functions
function kcalOf(item) {
  // Carbs and protein: 4 kcal/g, Fat: 9 kcal/g
  // Note: sugars are already included in carbs, so we don't add them separately
  return (4 * item.carbsPer100g + 4 * item.proteinPer100g + 9 * item.fatPer100g);
}

// Sequential Least Squares optimizer with proper constraint prioritization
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

  // Use Sequential Quadratic Programming approach
  // Solve in priority order: kcal, protein, fiber, then other macros

  let vars = new Array(n).fill(100); // Start with 100g of each

  // Run multiple optimization passes with different priorities
  for (let pass = 0; pass < 5; pass++) {
    for (let iter = 0; iter < 5000; iter++) {
      const s = total(vars);

      // Calculate all errors
      const kcalErr = s.kcal - targets.kcal;
      const protErr = s.prot - targets.protein;
      const fibErr = s.fib - targets.fibre;
      const carbErr = s.carbs - targets.carbs;
      const fatErr = s.fat - targets.fat;
      const sugErr = s.sugars - targets.sugars;
      const satErr = s.sat - targets.saturates;

      // Check if we're done
      if (Math.abs(kcalErr) < 0.1 && Math.abs(protErr) < 0.1 &&
          Math.abs(fibErr) < 1 && Math.abs(carbErr) < 1 && Math.abs(fatErr) < 1) {
        return { vars, totals: s, error: 0 };
      }

      // Compute Jacobian (derivative of each nutrient w.r.t. each food quantity)
      const J = {
        kcal: new Array(n),
        prot: new Array(n),
        fib: new Array(n),
        carbs: new Array(n),
        fat: new Array(n),
        sugars: new Array(n),
        sat: new Array(n),
        cost: new Array(n)
      };

      for (let i = 0; i < n; i++) {
        const it = selected[i];
        J.kcal[i] = kcalOf(it) / 100;
        J.prot[i] = it.proteinPer100g / 100;
        J.fib[i] = it.fiberPer100g / 100;
        J.carbs[i] = it.carbsPer100g / 100;
        J.fat[i] = it.fatPer100g / 100;
        J.sugars[i] = it.sugarsPer100g / 100;
        J.sat[i] = it.saturatesPer100g / 100;
        J.cost[i] = (it.costPer100g || 0) / 100;
      }

      // Build weighted least squares problem
      // Weights determine priority: higher = more important
      const weights = {
        kcal: 1e8,   // MUST be met
        prot: 1e7,   // MUST be met
        fib: 1e4,    // Should be met
        carbs: 100,  // Flexible
        fat: 100,    // Flexible
        sugars: 10,  // Flexible within carbs
        sat: 10      // Flexible within fats
      };

      if (optimizeCost) {
        weights.cost = 0.01; // Very low priority
      }

      // Compute step using weighted least squares
      // We want to find delta such that J * delta ≈ -error
      const delta = new Array(n).fill(0);

      // Use Gauss-Newton iteration
      const stepSize = 0.3; // Conservative step

      for (let i = 0; i < n; i++) {
        let numerator = 0;

        numerator += weights.kcal * J.kcal[i] * kcalErr;
        numerator += weights.prot * J.prot[i] * protErr;
        numerator += weights.fib * J.fib[i] * fibErr;
        numerator += weights.carbs * J.carbs[i] * carbErr;
        numerator += weights.fat * J.fat[i] * fatErr;
        numerator += weights.sugars * J.sugars[i] * sugErr;
        numerator += weights.sat * J.sat[i] * satErr;

        if (optimizeCost) {
          numerator += weights.cost * J.cost[i] * s.cost;
        }

        // Diagonal approximation of Hessian (J^T W J)
        let denominator =
          weights.kcal * J.kcal[i] * J.kcal[i] +
          weights.prot * J.prot[i] * J.prot[i] +
          weights.fib * J.fib[i] * J.fib[i] +
          weights.carbs * J.carbs[i] * J.carbs[i] +
          weights.fat * J.fat[i] * J.fat[i] +
          weights.sugars * J.sugars[i] * J.sugars[i] +
          weights.sat * J.sat[i] * J.sat[i];

        if (optimizeCost) {
          denominator += weights.cost * J.cost[i] * J.cost[i];
        }

        if (denominator > 1e-10) {
          delta[i] = -stepSize * numerator / denominator;
        }
      }

      // Update with bounds
      for (let i = 0; i < n; i++) {
        vars[i] = Math.max(0, Math.min(2000, vars[i] + delta[i]));
      }
    }
  }

  return { vars, totals: total(vars), error: 0 };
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

  data.forEach((f, idx) => {
    const div = document.createElement('div');
    div.className = 'food-item';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = 'f' + idx;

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
