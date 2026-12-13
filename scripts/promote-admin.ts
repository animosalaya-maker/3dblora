import { db } from "../lib/db";

async function main() {
  const email = process.env.BELORA_ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) {
    throw new Error("Set BELORA_ADMIN_EMAIL to the already-registered account to promote.");
  }

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, disabledAt: true }
  });

  if (!user) {
    throw new Error("Account not found. Register the account before promoting it.");
  }
  if (user.disabledAt) {
    throw new Error("Disabled accounts cannot be promoted to administrator.");
  }

  if (user.role !== "ADMIN") {
    await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  }

  process.stdout.write(`Administrator role confirmed for ${user.email}.\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : "Admin promotion failed."}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
