export type CabinetSpec = {
  width: number;
  height: number;
  depth: number;
  doors: number;
  shelves: number;
  thickness: number;
  finish: "oak" | "walnut" | "black";
};

export const defaultCabinet: CabinetSpec = {
  width: 2400,
  height: 2200,
  depth: 600,
  doors: 4,
  shelves: 3,
  thickness: 18,
  finish: "oak"
};

export function validateCabinet(spec: CabinetSpec): string[] {
  const errors: string[] = [];

  const validateFiniteRange = (
    value: number,
    min: number,
    max: number,
    label: string,
    rangeMessage: string
  ) => {
    if (!Number.isFinite(value)) {
      errors.push(label + " يجب أن تكون قيمة رقمية صالحة.");
    } else if (!Number.isSafeInteger(value)) {
      errors.push(label + " يجب أن تكون عدداً صحيحاً بالميليمتر.");
    } else if (value < min || value > max) {
      errors.push(rangeMessage);
    }
  };

  validateFiniteRange(spec.width, 300, 6000, "العرض", "العرض يجب أن يكون بين 300 و6000 مم.");
  validateFiniteRange(spec.height, 300, 4000, "الارتفاع", "الارتفاع يجب أن يكون بين 300 و4000 مم.");
  validateFiniteRange(spec.depth, 200, 1500, "العمق", "العمق يجب أن يكون بين 200 و1500 مم.");
  validateFiniteRange(spec.thickness, 12, 40, "سماكة الألواح", "سماكة الألواح يجب أن تكون بين 12 و40 مم.");

  if (!Number.isFinite(spec.doors)) {
    errors.push("عدد الأبواب يجب أن يكون قيمة رقمية صالحة.");
  } else if (!Number.isInteger(spec.doors)) {
    errors.push("عدد الأبواب يجب أن يكون عدداً صحيحاً.");
  } else if (spec.doors < 1 || spec.doors > 12) {
    errors.push("عدد الأبواب يجب أن يكون بين 1 و12.");
  }

  if (!(["oak", "walnut", "black"] as const).includes(spec.finish)) {
    errors.push("الخامة المختارة غير صالحة.");
  }

  if (!Number.isFinite(spec.shelves)) {
    errors.push("عدد الرفوف يجب أن يكون قيمة رقمية صالحة.");
  } else if (!Number.isInteger(spec.shelves)) {
    errors.push("عدد الرفوف يجب أن يكون عدداً صحيحاً.");
  } else if (spec.shelves < 0 || spec.shelves > 20) {
    errors.push("عدد الرفوف يجب أن يكون بين 0 و20.");
  }

  return errors;
}
