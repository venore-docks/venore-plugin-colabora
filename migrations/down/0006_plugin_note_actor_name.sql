-- Reversao manual de 0006_plugin_note_actor_name (o drizzle nao tem migration de volta). Rodar a mao e apagar a linha
-- da 0006 na tabela de controle das migrations do plugin. Perde: o nome de quem fez cada evento do Planner no
-- Historico, e os proprios eventos do Planner (kind = 'planner'), que a versao anterior mostraria como "interrompido".
BEGIN;
DELETE FROM "colabora"."plugin_notes" WHERE "kind" = 'planner';
ALTER TABLE "colabora"."plugin_notes" DROP COLUMN "actor_name";
COMMIT;
