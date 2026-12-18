// Lote 2 · Frente B — testes cruzando módulos/telas pelo código-fonte (mesmo
// padrão de LoginView.test.ts): o comportamento de cada tela é difícil de
// alcançar sem banco/sessão, então confere-se a fiação que garante a regra.
// As regras puras estão em papeis.test, recuperacaoSenha.test, setores.test,
// cargos.test e fornecedores.test; o registro no banco, no caso SQL
// supabase/tests/casos/*_lote2_permissoes.sql.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ler = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('permissões: salvar explícito e confirmação só ao ampliar', () => {
  it('ficha da pessoa: combobox é rascunho, grava no "Salvar perfil"', () => {
    const fonte = ler('../components/collaborators/Employee360Modal.tsx');
    expect(fonte).toContain('Salvar perfil');
    expect(fonte).toContain('ampliaAcesso(atual, novo)');
    expect(fonte).not.toContain('mudarPerfil(e.target.value');
    // Registro de quem mudou aparece na ficha
    expect(fonte).toContain('HistoricoAlteracoes entidade="colaboradores"');
  });

  it('permissões por empresa: rascunho até "Salvar permissões", sem salvar no clique', () => {
    const fonte = ler('../components/settings/PermissoesPorEmpresa.tsx');
    expect(fonte).toContain('Salvar permissões');
    expect(fonte).toContain('ampliaAcesso(');
    expect(fonte).not.toContain('mudarOutra');
    expect(fonte).not.toContain('mudarOrigem');
  });

  it('pessoas e acessos: confirma qualquer ampliação, não só virar administrador', () => {
    const fonte = ler('../components/settings/PessoasAcessosView.tsx');
    expect(fonte).toContain('ampliaAcesso(papelAtual(emp), papel)');
    expect(fonte).not.toContain("papel === 'ti_admin' && emp");
  });

  it('boas-vindas e dar acesso a mim também confirmam ao ampliar', () => {
    expect(ler('../components/dashboard/BoasVindas.tsx')).toContain('ampliaAcesso(atual, papel)');
    expect(ler('../components/settings/EmpresasView.tsx')).toContain('Dar acesso a mim');
    expect(ler('../components/settings/EmpresasView.tsx')).toContain("titulo: 'Ampliar acesso'");
  });
});

describe('esqueci minha senha: confirmação nos dois logins, mesma fonte', () => {
  it('landing e app usam o fluxo único de utils/recuperacaoSenha', () => {
    for (const rel of ['../landing/LoginRapido.tsx', '../components/auth/LoginView.tsx']) {
      const fonte = ler(rel);
      expect(fonte, rel).toContain('recuperacaoSenha.ts');
      expect(fonte, rel).toContain('cancelarRecuperacao');
      expect(fonte, rel).toContain('recuperacao.email');
      expect(fonte, rel).toContain('MENSAGEM_RECUPERACAO');
    }
  });
});

describe('criar sem sair do formulário', () => {
  it('colaborador: novo setor inline com a validação única e cargo com sugestões', () => {
    const fonte = ler('../components/collaborators/NewEmployeeModal.tsx');
    expect(fonte).toContain('validarNovoSetor(departments');
    expect(fonte).toContain('Criar setor e selecionar');
    expect(fonte).toContain('setSetorId(item.id)');
    expect(fonte).toContain('cargosExistentes(employees)');
    expect(fonte).toContain('cargoCanonico(cargo, cargos)');
    // Configurações usa a mesma validação (fonte única)
    expect(ler('../components/settings/SetoresSettings.tsx')).toContain('validarNovoSetor(departments');
  });

  it('cotação e software: mesmo modal de fornecedor, criado já selecionado', () => {
    const cotacao = ler('../components/compras/ItensDoPedido.tsx');
    expect(cotacao).toContain('+ Novo fornecedor');
    expect(cotacao).toContain('FornecedorFormModal');
    expect(cotacao).toContain('fornecedorId: f.id');
    const software = ler('../components/assets/SoftwareFormModal.tsx');
    expect(software).toContain('FornecedorFormModal');
    expect(software).toContain('onSalvo={(f) => setFornecedorId(f.id)}');
    // E o modal usa a validação única anti-duplicado
    expect(ler('../components/fornecedores/FornecedorFormModal.tsx')).toContain('validarFornecedor(fornecedores');
  });
});
