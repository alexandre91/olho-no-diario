/** Aplica as migrações de db/migracoes no banco de DATABASE_URL. */
import { conectar } from "@/lib/db/conexao";
import { migrar } from "@/lib/db/migrar";

const db = conectar(undefined, { max: 1 });
try {
  const aplicadas = await migrar(db);
  console.log(aplicadas.length ? `Aplicadas: ${aplicadas.join(", ")}` : "Banco já está atualizado.");
} finally {
  await db.fechar();
}
