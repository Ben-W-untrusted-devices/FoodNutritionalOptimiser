# Food Nutritional Optimizer

A web-based tool that helps you create nutritionally balanced meal plans from a selection of foods. Uses optimization algorithms to find the best combination of foods to meet your daily nutritional targets while optionally minimizing cost.

## Features

- **Smart Optimization**: Uses simulated annealing algorithm for better convergence to nutritional targets
- **Cost Optimization**: Optionally minimize the cost of your daily meal plan
- **Custom Foods**: Add your own foods via JSON input
- **Visual Feedback**: Clear display of how close you are to each nutritional target
- **Pre-loaded Database**: Comes with common foods already configured
- **Flexible Targets**: Customize all nutritional targets (carbs, protein, fat, fiber, etc.)

## Usage

### Quick Start

1. Open `FoodNutritionalOptimiser.html` in a web browser

2. Select the foods you have available (or want to use)
3. Adjust nutritional targets if needed
4. Click "Optimize" to generate your meal plan
5. Optional: Check "Minimize cost" to find the cheapest option

### Adding Custom Foods

Paste a JSON array into the text area and click "Load Foods". Format:

```json
[
  {
    "name": "Apple",
    "carbsPer100g": 14,
    "sugarsPer100g": 10,
    "fatPer100g": 0.2,
    "saturatesPer100g": 0,
    "proteinPer100g": 0.3,
    "fiberPer100g": 2.4,
    "costPer100g": 0.5
  }
]
```

All nutritional values are per 100g. Cost is optional.

## Technical Details

### Optimization Algorithm

The app uses simulated annealing, which:
- Starts with equal portions of all selected foods
- Iteratively adjusts portions to minimize nutritional error
- Uses "temperature" to avoid local minima
- Prioritizes hitting calorie targets first (hard constraint)
- Then minimizes error for other nutrients (soft constraints)

### Files

- `FoodNutritionalOptimiser.html` - Main HTML structure
- `app.js` - Optimization logic and UI handling
- `styles.css` - Modern, responsive styling
- `known-foods.js` - Pre-configured food database

## Bug Fixes from v1

- Fixed double-counting of sugars in calorie calculation
- Fixed inconsistent property naming (saturates vs sat)
- Rewrote optimizer using gradient descent with backtracking line search
- Added proper constraint prioritization (calories and protein are hard constraints)
- Added proper error handling and input validation
- Separated concerns (HTML/CSS/JS in separate files)
- Built with TDD approach - all test cases passing in test.html

## Optimizer Details

The optimizer uses projected gradient descent with:
- Analytical gradients for accuracy
- Backtracking line search for robustness
- Weighted least squares with priority enforcement:
  - **Calories**: 10,000x weight (hard constraint, must be met)
  - **Protein**: 10,000x weight (hard constraint, must be met)
  - **Fiber**: 1,000x weight (high priority)
  - **Carbs/Fat**: 100x weight (medium priority, flexible)
  - **Sugars/Saturates**: 10x weight (low priority, flexible within macros)

## Testing

Open `test.html` in a browser to run the test suite and verify the optimizer works correctly.
