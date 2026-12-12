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
  if (spec.width < 300 || spec.width > 6000) errors.push("العرض يجب أن يكون بين 300 و6000 مم.");
  if (spec.height < 300 || spec.height > 4000) errors.push("الارتفاع يجب أن يكون بين 300 و4000 مم.");
  if (spec.depth < 200 || spec.depth > 1500) errors.push("العمق يجب أن يكون بين 200 و1500 مم.");
  if (spec.doors < 1 || spec.doors > 12) errors.push("عدد الأبواب يجب أن يكون بين 1 و12.");
  if (spec.shelves < 0 || spec.shelves > 20) errors.push("عدد الرفوف يجب أن يكون بين 0 و20.");
  if (spec.thickness < 12 || spec.thickness > 40) errors.push("سماكة الألواح يجب أن تكون بين 12 و40 مم.");
  return errors;
}
