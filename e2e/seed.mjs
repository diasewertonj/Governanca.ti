// Carga fictícia do teste E2E — SÓ no Supabase LOCAL.
// Senhas geradas na hora e gravadas só em e2e/.auth/usuarios.json (ignorado pelo git).
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { exigirLocal } from './apoio/local.mjs';

const pasta = path.dirname(fileURLToPath(import.meta.url));
const ambiente = () => JSON.parse(fs.readFileSync(path.join(pasta, '.auth/ambiente.json'), 'utf8'));

// Senha forte: letras maiúsculas/minúsculas e números (regra do app: ≥10, letras e números)
const gerarSenha = () => `E2e${crypto.randomBytes(12).toString('base64url').replace(/[-_]/g, 'x')}9`;

// Pessoas da Demo Ltda (emp-0001). chave = nome usado nos testes.
export const PESSOAS = [
  { chave: 'admin', id: 'e2e-admin', nome: 'Ana Admin', email: 'admin@demo.e2e.test', role: 'ti_admin', cargo: 'Coordenadora de T.I.', setor: 'dep-ti' },
  { chave: 'suporte', id: 'e2e-suporte', nome: 'Sergio Suporte', email: 'suporte@demo.e2e.test', role: 'ti_suporte', cargo: 'Analista de suporte', setor: 'dep-ti' },
  { chave: 'rh', id: 'e2e-rh', nome: 'Rita RH', email: 'rh@demo.e2e.test', role: 'rh', cargo: 'Analista de RH', setor: 'dep-rh' },
  { chave: 'compras', id: 'e2e-compras', nome: 'Carlos Compras', email: 'compras@demo.e2e.test', role: 'compras', cargo: 'Comprador', setor: 'dep-adm' },
  { chave: 'gestor', id: 'e2e-gestor', nome: 'Gustavo Gestor', email: 'gestor@demo.e2e.test', role: 'colaborador', cargo: 'Gerente comercial', setor: 'dep-com' },
  { chave: 'colaborador', id: 'e2e-colab', nome: 'Clara Colaboradora', email: 'colaborador@demo.e2e.test', role: 'colaborador', cargo: 'Vendedora', setor: 'dep-com', gestor: 'e2e-gestor' },
  { chave: 'externo', id: 'e2e-externo', nome: 'Eduardo Externo', email: 'externo@demo.e2e.test', role: 'colaborador', cargo: 'Consultor externo', setor: 'dep-com', externo: true },
  { chave: 'multi', id: 'e2e-multi', nome: 'Marta Multiempresa', email: 'multi@demo.e2e.test', role: 'ti_suporte', cargo: 'Analista de T.I.', setor: 'dep-ti' },
  // Desligamento completo (spec 16): conta Microsoft 365 + licença + notebook com ela; tem login
  // para assinar o recibo de devolução antes de perder o acesso.
  { chave: 'desligada', id: 'e2e-off', nome: 'Olga Offboarding', email: 'olga@demo.e2e.test', role: 'colaborador', cargo: 'Analista comercial', setor: 'dep-com', gestor: 'e2e-gestor' },
];
// Sem login ainda: usada para criar acesso, admitir/desligar
const SEM_LOGIN = [
  { id: 'e2e-sem-login', nome: 'Paulo Sem Login', email: 'paulo@demo.e2e.test', role: 'colaborador', cargo: 'Assistente', setor: 'dep-com' },
  { id: 'e2e-desligar', nome: 'Diego Desligamento', email: 'diego@demo.e2e.test', role: 'colaborador', cargo: 'Vendedor', setor: 'dep-com', gestor: 'e2e-gestor' },
];
export const DONO_PLATAFORMA = { chave: 'plataforma', email: 'dono@plataforma.e2e.test', nome: 'Dono da Plataforma' };

const q = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

function sqlCarga() {
  const pessoas = [...PESSOAS, ...SEM_LOGIN];
  const colabs = pessoas
    .map(
      (p, i) =>
        `(${q(p.id)}, ${q(`E2E${100 + i}`)}, ${q(p.nome)}, ${q(p.email)}, ${q(p.cargo)}, ${q(p.setor)}, 'ativo', ${q(p.role)}, '2025-01-10', ${q(p.gestor)}, ${q(p.externo ? 'externo' : 'colaborador')}, 'emp-0001')`
    )
    .join(',\n  ');
  return `
\\set ON_ERROR_STOP 1
begin;
-- Igual à produção: a conta nº 1 é a interna (modelo de configuração das contas novas)
update public.contas set nome = 'Conta Demo', origem = 'interno' where id = 'conta-0001';
update public.empresas set nome = 'Demo Ltda' where id = 'emp-0001';
insert into public.empresas (id, conta_id, nome) values ('emp-0002', 'conta-0001', 'Filial Norte Ltda') on conflict (id) do nothing;
select set_config('app.empresa', 'emp-0001', true);
insert into public.configuracoes_empresa (id, empresa_id, razao_social, nome_fantasia, cnpj, endereco, cidade_uf, cep, email_ti, telefone_ti, texto_termo_entrega, texto_termo_devolucao, boas_vindas_em)
values ('config_principal', 'emp-0001', 'Demo Ltda', 'Demo Ltda', '00.000.000/0001-91', 'Rua Fictícia, 100', 'São Paulo/SP', '01000-000', 'ti@demo.e2e.test', '(11) 3000-0000',
        'Recebo o equipamento descrito e me comprometo a zelar por ele.', 'Devolvo o equipamento descrito nas condições registradas.', now())
on conflict (id) do update set razao_social = excluded.razao_social, nome_fantasia = excluded.nome_fantasia;

insert into public.departamentos (id, nome, codigo, empresa_id) values
  ('dep-ti', 'Tecnologia da Informação', 'TI', 'emp-0001'),
  ('dep-rh', 'Recursos Humanos', 'RH', 'emp-0001'),
  ('dep-adm', 'Administrativo', 'ADM', 'emp-0001'),
  ('dep-com', 'Comercial', 'COM', 'emp-0001');
insert into public.unidades (id, nome, empresa_id) values ('uni-sp', 'Matriz São Paulo', 'emp-0001'), ('uni-rj', 'Escritório Rio', 'emp-0001');

insert into public.colaboradores (id, matricula, nome, email, cargo, setor_id, status, role, data_admissao, gestor_id, tipo_vinculo, empresa_id) values
  ${colabs};

insert into public.fornecedores (id, nome, empresa_id) values
  ('forn-dell', 'Dell Computadores do Brasil', 'emp-0001'),
  ('forn-ms', 'Microsoft do Brasil', 'emp-0001'),
  ('forn-vivo', 'Telefônica Vivo', 'emp-0001');

insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id) values
  ('ast-nb-1', 'E2E-NB-001', 'Notebook Dell Latitude 5440', 'hardware', 'Dell', 'Latitude 5440', 'E2ESN0001', 'disponivel', 'Estoque de T.I.', 'emp-0001'),
  ('ast-nb-2', 'E2E-NB-002', 'Notebook Dell Latitude 5440', 'hardware', 'Dell', 'Latitude 5440', 'E2ESN0002', 'disponivel', 'Estoque de T.I.', 'emp-0001'),
  ('ast-nb-3', 'E2E-NB-003', 'Notebook Dell Latitude 5440', 'hardware', 'Dell', 'Latitude 5440', 'E2ESN0003', 'em_uso', 'Comercial', 'emp-0001'),
  ('ast-nb-5', 'E2E-NB-005', 'Notebook Dell Latitude 5440', 'hardware', 'Dell', 'Latitude 5440', 'E2ESN0005', 'disponivel', 'Estoque de T.I.', 'emp-0001'),
  ('ast-nb-6', 'E2E-NB-006', 'Notebook Dell Latitude 5440', 'hardware', 'Dell', 'Latitude 5440', 'E2ESN0006', 'disponivel', 'Estoque de T.I.', 'emp-0001'),
  ('ast-nb-7', 'E2E-NB-007', 'Notebook Dell Latitude 5440', 'hardware', 'Dell', 'Latitude 5440', 'E2ESN0007', 'disponivel', 'Estoque de T.I.', 'emp-0001'),
  ('ast-mon-1', 'E2E-MON-001', 'Monitor Dell 24', 'periferico', 'Dell', 'P2422H', 'E2ESN0101', 'disponivel', 'Estoque de T.I.', 'emp-0001');
update public.ativos set custodiante_id = 'e2e-colab' where id = 'ast-nb-3';
-- Olga (desligamento completo): notebook em uso com ela e conta Microsoft 365
insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, custodiante_id, empresa_id) values
  ('ast-nb-olga', 'E2E-NB-OLGA', 'Notebook Lenovo ThinkPad E14', 'hardware', 'Lenovo', 'ThinkPad E14', 'E2ESNOLGA1', 'em_uso', 'Comercial', 'e2e-off', 'emp-0001');
insert into public.historico_custodia (id, ativo_id, colaborador_id, colaborador_nome, data_entrega, empresa_id) values
  ('hc-olga-nb', 'ast-nb-olga', 'e2e-off', 'Olga Offboarding', '2025-01-10', 'emp-0001');
insert into public.colaborador_recursos (id, colaborador_id, tipo, nome, identificador, status, concedido_em, empresa_id) values
  ('rec-olga-m365', 'e2e-off', 'conta', 'Microsoft 365', 'olga@demo.e2e.test', 'ativo', now(), 'emp-0001');
-- Locais físicos do estoque (recebimento de compra escolhe onde o item fica)
insert into public.locais (id, empresa_id, unidade_id, nome, ativo) values
  ('loc-estoque-ti', 'emp-0001', 'uni-sp', 'Sala da T.I. — armário 1', true);

insert into public.estoque_itens (id, nome, empresa_id) values
  ('est-mouse', 'Mouse USB', 'emp-0001'), ('est-teclado', 'Teclado USB', 'emp-0001');

-- 22/12: preço por assento de verdade (R$ 62,50 × 10 = R$ 625,00/mês). Antes só valor_assento ia gravado,
-- sem preco_por_assento nem valor_mensal: a tela (valor fechado) mostrava R$ 0,00
insert into public.licencas_software (id, nome, fornecedor, assentos_totais, preco_por_assento, valor_assento, valor_mensal, data_renovacao, empresa_id) values
  ('lic-m365', 'Microsoft 365 Business Standard', 'Microsoft do Brasil', 10, true, 62.5, 625, '2027-06-30', 'emp-0001');
-- O assento da Olga (o gatilho registra a atribuição em licenca_atribuicoes)
update public.licencas_software set colaboradores_ids = '["e2e-off"]'::jsonb where id = 'lic-m365';

insert into public.linhas_telefonicas (id, numero, empresa_id) values ('lin-1', '(11) 90000-0001', 'emp-0001');

insert into public.contratos (id, fornecedor_id, tipo, descricao, inicio, valor, empresa_id) values
  ('ctr-dell', 'forn-dell', 'suporte', 'Suporte on-site Dell', '2026-01-01', 1200, 'emp-0001');

insert into public.faturas (id, contrato_id, competencia, valor, vencimento, empresa_id) values
  ('fat-dell-11', 'ctr-dell', '2026-11-01', 1200, '2026-11-10', 'emp-0001');

-- Filial Norte: dado que a Demo Ltda NUNCA pode ver
select set_config('app.empresa', 'emp-0002', true);
insert into public.configuracoes_empresa (id, empresa_id, razao_social, nome_fantasia, cnpj, endereco, cidade_uf, cep, email_ti, telefone_ti, texto_termo_entrega, texto_termo_devolucao, boas_vindas_em)
values ('config_emp-0002', 'emp-0002', 'Filial Norte Ltda', 'Filial Norte Ltda', '00.000.000/0002-72', 'Av. Fictícia, 200', 'Belém/PA', '66000-000', 'ti.norte@demo.e2e.test', '(91) 3000-0000', 'Recebo o equipamento.', 'Devolvo o equipamento.', now());
insert into public.departamentos (id, nome, codigo, empresa_id) values ('dep-norte', 'Operações Norte', 'NOR', 'emp-0002');
insert into public.ativos (id, tag, nome, categoria, marca, modelo, serial_number, status, localizacao_fisica, empresa_id) values
  ('ast-norte-1', 'NORTE-NB-001', 'Notebook exclusivo da Filial Norte', 'hardware', 'Lenovo', 'T14', 'NORTESN001', 'disponivel', 'Belém', 'emp-0002');
commit;
`;
}

function psql(container, sql, rotulo) {
  try {
    return execFileSync('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1', '-tA'], {
      input: sql,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (err) {
    throw new Error(`Falha em ${rotulo}:\n${err.stderr || err.stdout}`, { cause: err });
  }
}

export async function semear() {
  const amb = ambiente();
  exigirLocal(amb.apiUrl);
  psql(amb.container, sqlCarga(), 'carga fictícia');

  const admin = createClient(amb.apiUrl, amb.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const usuarios = {};
  for (const p of [...PESSOAS, DONO_PLATAFORMA]) {
    const senha = gerarSenha();
    const { data, error } = await admin.auth.admin.createUser({ email: p.email, password: senha, email_confirm: true, user_metadata: { full_name: p.nome } });
    if (error) throw new Error(`Login de ${p.email}: ${error.message}`);
    usuarios[p.chave] = { email: p.email, senha, uid: data.user.id, colaboradorId: p.id || null, nome: p.nome };
    // O banco não liga login pelo e-mail: liga à ficha como a função de servidor faz
    if (p.id) {
      const { error: erroLigar } = await admin.rpc('ligar_login_colaborador', { p_colaborador: p.id, p_uid: data.user.id });
      if (erroLigar) throw new Error(`Ligar o login de ${p.email}: ${erroLigar.message}`);
    }
  }
  // Dono da plataforma, responsável pela conta e acesso da Marta à Filial Norte
  psql(
    amb.container,
    `insert into public.plataforma_admins (auth_user_id) values ('${usuarios.plataforma.uid}');
     insert into public.conta_admins (conta_id, auth_user_id) values ('conta-0001', '${usuarios.admin.uid}') on conflict do nothing;
     -- Mesmo caminho da tela "Dar acesso": cria o cadastro da Marta na Filial Norte
     select public.dar_acesso_empresa('${usuarios.multi.uid}', 'emp-0002', 'ti_admin');
     select count(*) from public.vinculos;`,
    'vínculos'
  );
  fs.writeFileSync(path.join(pasta, '.auth/usuarios.json'), JSON.stringify(usuarios, null, 2));
  console.log(`> Carga fictícia: ${Object.keys(usuarios).length} logins (senhas em e2e/.auth/usuarios.json)`);
}
