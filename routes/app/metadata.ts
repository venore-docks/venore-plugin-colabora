import type { Metadata } from "next";
import { getBrandConfig } from "@venore/plugin-sdk/brand";
import { appNames } from "../../shared/app-manifest";
import { readWizardConfig } from "../../shared/wizard-config";

// <head> de toda página do app (o dispatcher /ext do core lê o generateMetadata da entrada). Manifest, ícone do iOS e
// modo app NÃO são mais declarados aqui: vêm do core (Apps instaláveis, contributions.ts → `installableApps`), que só
// os publica quando o admin deixa o app ligado. Por isso esta página não declara `icons`/`manifest`/`appleWebApp`
// (declarar substituiria os do core). `noindex`: é uma área logada.
export async function appMetadata(): Promise<Metadata> {
  const [brand, config] = await Promise.all([getBrandConfig(), readWizardConfig()]);
  const { name } = appNames(config.appName, brand.siteName);
  return {
    title: name,
    formatDetection: { telephone: false },
    robots: { index: false, follow: false },
  };
}
