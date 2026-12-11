import Link from "../../public/nav-link";
import { ExternalLink, Image as ImageIcon, Smartphone } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@venore/plugin-sdk/ui";
import { AdminShell, SectionHeader, guardAdmin } from "../admin-shell";

const APP_URL = "/ext/colabora/app";

export default async function ColaboraAdminAppPage() {
  const denied = await guardAdmin();
  if (denied) return denied;

  return (
    <AdminShell>
      <section className="space-y-4">
        <SectionHeader
          title="App no celular"
          description="O Colabora também funciona como app instalável (PWA), sem o menu e o rodapé do portal. É a mesma conta e as mesmas telas."
          actions={
            <Button variant="outline" asChild>
              <a href={APP_URL} target="_blank" rel="noreferrer">
                <ExternalLink className="size-4" aria-hidden />
                Abrir o app
              </a>
            </Button>
          }
        />

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
                Nome, ícone e instalação
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Ficam em <span className="font-medium text-foreground">Configurações → Apps instaláveis</span>, junto dos outros apps do site: lá você liga ou
                desliga a instalação do Colabora e escolhe nome e ícone.
              </p>
              <Button variant="outline" size="sm" asChild>
                <Link href="/admin/settings/apps">Abrir Apps instaláveis</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Smartphone className="size-4 text-muted-foreground" aria-hidden />
                Como instalar
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Endereço do app: <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">{APP_URL}</code>
              </p>
              <ol className="list-decimal space-y-1.5 ps-5 text-muted-foreground">
                <li>Abra o endereço do app no navegador do celular e entre com sua conta.</li>
                <li>
                  <span className="font-medium text-foreground">Android (Chrome):</span> toque em “Instalar app” no aviso ou no menu ⋮.
                </li>
                <li>
                  <span className="font-medium text-foreground">iPhone (Safari):</span> toque em Compartilhar e depois em “Adicionar à Tela de Início”.
                </li>
              </ol>
              <p className="text-xs text-muted-foreground">Notificações push e modo offline ainda não estão disponíveis.</p>
            </CardContent>
          </Card>
        </div>
      </section>
    </AdminShell>
  );
}
