import { supabase } from "./supabase.ts";

const tables = ["shops", "users", "appointments", "reviews"] as const;

for (const table of tables) {
  const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (error) {
    console.log(`${table}: ${error.message}`);
    continue;
  }
  console.log(`${table}: connected, ${count ?? 0} rows visible`);
}
