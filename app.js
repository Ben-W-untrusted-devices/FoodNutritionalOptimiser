// Utility functions
function kcalOf(item) {
  // Carbs and protein: 4 kcal/g, Fat: 9 kcal/g
  // Note: sugars are already included in carbs, so we don't add them separately
  return (4 * item.carbsPer100g + 4 * item.proteinPer100g + 9 * item.fatPer100g);
}

// Optimization algorithm using simulated annealing for better convergence
function optimise(selected, targets, options = {}) {
  const n = selected.length;
  if (n === 0) return null;

  const optimizeCost = options.optimizeCost || false;
  const maxIterations = options.maxIterations || 5000;

  // Initialize with equal portions
  const vars = new Array(n).fill(50);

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

  function error(vars) {
    const s = total(vars);

    // Hard constraint: kcal must be close to target
    const kcalErr = Math.abs(s.kcal - targets.kcal);
    if (kcalErr > 100) return kcalErr * kcalErr * 1e6;

    // Soft constraints: minimize squared errors with weights
    const wCarbs = 1, wSug = 0.5, wFat = 1, wSat = 3, wProt = 2, wFib = 2;
    let err = wCarbs * (s.carbs - targets.carbs) ** 2 +
              wSug * (s.sugars - targets.sugars) ** 2 +
              wFat * (s.fat - targets.fat) ** 2 +
              wSat * (s.sat - targets.saturates) ** 2 +
              wProt * (s.prot - targets.protein) ** 2 +
              wFib * (s.fib - targets.fibre) ** 2;

    // Add cost to error if optimizing for cost
    if (optimizeCost) {
      err += s.cost * 100; // Weight cost appropriately
    }

    return err;
  }

  // Simulated annealing
  let temperature = 100;
  const coolingRate = 0.9995;
  let currentError = error(vars);

  for (let iter = 0; iter < maxIterations; iter++) {
    // Cool down
    if (iter % 100 === 0) {
      temperature *= coolingRate;
    }

    // Try to modify a random variable
    const i = Math.floor(Math.random() * n);
    const old = vars[i];

    // Adaptive step size based on temperature
    const step = (Math.random() - 0.5) * temperature;
    vars[i] = Math.max(0, Math.min(1000, old + step)); // Cap at 1kg

    const newError = error(vars);
    const delta = newError - currentError;

    // Accept if better, or accept with probability based on temperature
    if (delta < 0 || Math.random() < Math.exp(-delta / temperature)) {
      currentError = newError;
    } else {
      vars[i] = old;
    }

    // Early stopping if we found a very good solution
    if (currentError < 1) break;
  }

  return { vars, totals: total(vars), error: currentError };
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
