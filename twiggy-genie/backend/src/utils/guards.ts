/**
 * Safety guardrails – called before anything reaches a user's cart or order.
 */

export interface DishSafe {
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  allergens: string[];
}

type DietType = 'veg' | 'egg' | 'nonveg' | 'jain';

/** Returns a human-readable rejection reason, or null if the dish is safe. */
export function checkDishSafety(
  dish: DishSafe,
  userDiet: DietType,
  userAllergens: string[]
): string | null {
  // Allergen check
  const hit = userAllergens.find((a) => dish.allergens.includes(a));
  if (hit) return `This item contains ${hit}, which you are allergic to.`;

  // Diet check
  if (userDiet === 'veg' && dish.veg_type !== 'veg') {
    return 'This item is not vegetarian.';
  }
  if (userDiet === 'jain' && !dish.jain_friendly) {
    return 'This item is not Jain-friendly.';
  }
  if (userDiet === 'egg' && dish.veg_type === 'nonveg') {
    return 'This item contains non-vegetarian ingredients.';
  }

  return null;
}

/** Returns true if the order needs an extra confirmation prompt. */
export function requiresExtraConfirmation(totalAmount: number): boolean {
  return totalAmount > 2000;
}
