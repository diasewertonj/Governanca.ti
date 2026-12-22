// 23/12 (reteste D): "Novo equipamento" aberto pelo checklist vinha com o setor "Tecnologia da
// Informação" (padrão do cadastro) mesmo para pessoa do Comercial. O cadastro aberto pelo passo
// já nasce com o setor de quem vai receber; na entrega o banco confirma (gatilho
// trg_processo_item_setor_ativo, migration 20270135000000).
import type { Asset, Employee, OnboardingData } from '../types/index.ts';

/** Setor de quem recebe: o do cadastro da pessoa; antes do cadastro, o do pedido do RH */
export const setorDeQuemRecebe = (colab?: Pick<Employee, 'setorId'>, ob?: Pick<OnboardingData, 'setorId'>): string | undefined =>
  colab?.setorId || ob?.setorId || undefined;

/** Valores iniciais do "Novo equipamento" do passo, com o setor de quem recebe */
export const comSetorDeQuemRecebe = (inicial: Partial<Asset>, setorId?: string): Partial<Asset> =>
  setorId ? { ...inicial, setorId } : inicial;
