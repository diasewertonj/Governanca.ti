import { describe, expect, it } from 'vitest';
import type { Asset, Department, Employee } from '../types/index.ts';
import { contagemEquipamentos, ROTULO_CONTAGEM_EQUIPAMENTOS } from './usoGeral.ts';
import { equipeConfigurada } from './configuracaoInicial.ts';
import {
  celulaTexto,
  contarPlano,
  dataDaPlanilha,
  ordemDeGravacaoPessoas,
  planejarEquipamentos,
  planejarPessoas,
  tabelaDeCsv,
  tabelaDeMatriz,
  valorDaPlanilha,
} from './importacao.ts';
import { pessoasDaBase, totalPessoasDaBase } from './pessoas.ts';

const HOJE = '2026-12-18';

const departamentos: Department[] = [
  { id: 'dep-ti', nome: 'Tecnologia da Informação', codigo: 'TI', ativo: true },
  { id: 'dep-adm', nome: 'Administrativo', codigo: 'ADM', ativo: true },
  { id: 'dep-ops', nome: 'Operações e Logística', codigo: 'OPS', ativo: true },
  { id: 'dep-velho', nome: 'Setor Antigo', codigo: 'OLD', ativo: false },
];

const pessoa = (extra: Partial<Employee>): Employee =>
  ({
    id: 'emp-x',
    matricula: 'NX-1001',
    nome: 'Admin',
    email: 'admin@empresa.com.br',
    cargo: 'Administrador de T.I.',
    setorId: 'dep-ti',
    status: 'ativo',
    dataAdmissao: '2026-01-01',
    role: 'ti_admin',
    temLogin: true,
    ...extra,
  }) as Employee;

const admin = pessoa({});

const csvPessoas = (linhas: string[]) =>
  tabelaDeCsv(['nome;email;cargo;setor_codigo;matricula;gestor_email;data_admissao;telefone', ...linhas].join('\n'));

describe('Lote 2 · leitura da planilha', () => {
  it('CSV com ;, aspas, BOM e acento no cabeçalho', () => {
    const t = tabelaDeCsv('﻿Nome;E-mail;Cargo;Setor (código)\n"Ana; Clara";ana@empresa.com.br;Analista;TI');
    expect(t.colunas).toEqual(['nome', 'e_mail', 'cargo', 'setor_codigo']);
    expect(t.linhas).toHaveLength(1);
    expect(t.linhas[0].numero).toBe(2);
    expect(t.linhas[0].valores.nome).toBe('Ana; Clara');
  });

  it('CSV com vírgula e linha vazia no meio (número da linha se mantém)', () => {
    const t = tabelaDeCsv('nome,email\nAna,ana@empresa.com.br\n\nBruno,bruno@empresa.com.br');
    expect(t.linhas.map((l) => l.numero)).toEqual([2, 4]);
  });

  it('célula do Excel: data em UTC não anda um dia, número perde o .0, sim/não', () => {
    expect(celulaTexto(new Date(Date.UTC(2026, 0, 2)))).toBe('2026-01-02');
    expect(celulaTexto(1007)).toBe('1007');
    expect(celulaTexto(4500.5)).toBe('4500.5');
    expect(celulaTexto(true)).toBe('sim');
    expect(celulaTexto(null)).toBe('');
  });

  it('matriz do .xlsx vira a mesma tabela do CSV', () => {
    const t = tabelaDeMatriz([
      ['nome', 'email', 'cargo', 'setor_codigo', 'data_admissao'],
      ['Ana Clara', 'ana@empresa.com.br', 'Analista', 'TI', new Date(Date.UTC(2026, 0, 2))],
    ]);
    const plano = planejarPessoas(t, { employees: [admin], departments: departamentos, hoje: HOJE });
    expect(plano.linhas[0].situacao).toBe('pronta');
    expect(plano.linhas[0].dados?.dataAdmissao).toBe('2026-01-02');
  });

  it('datas: formatos aceitos, série do Excel e data que não existe', () => {
    expect(dataDaPlanilha('02/01/2026')).toBe('2026-01-02');
    expect(dataDaPlanilha('2026-01-02')).toBe('2026-01-02');
    expect(dataDaPlanilha('46024')).toBe('2026-01-02'); // série do Excel
    expect(dataDaPlanilha('31/02/2026')).toBeNull();
    expect(dataDaPlanilha('ontem')).toBeNull();
    expect(dataDaPlanilha('')).toBeUndefined();
  });

  it('valores em reais nos formatos da planilha brasileira', () => {
    expect(valorDaPlanilha('1.234,56')).toBe(1234.56);
    expect(valorDaPlanilha('R$ 4.500,00')).toBe(4500);
    expect(valorDaPlanilha('899.90')).toBe(899.9);
    expect(valorDaPlanilha('-10')).toBeNull();
    expect(valorDaPlanilha('grátis')).toBeNull();
    expect(valorDaPlanilha('')).toBeUndefined();
  });
});

describe('Lote 2 · importar pessoas: prévia, erro por linha, duplicado pula', () => {
  const plano = planejarPessoas(
    csvPessoas([
      'Ana Clara;ana@empresa.com.br;Analista;TI;;;02/01/2026;',
      'Bruno Santos;bruno@empresa.com.br;Assistente;ADM;1007;ana@empresa.com.br;;',
      'Admin de novo;admin@empresa.com.br;Administrador;TI;;;;',
      'Ana repetida;ana@empresa.com.br;Analista;TI;;;;',
      'Sem cargo;semcargo@empresa.com.br;;TI;;;;',
      'Setor errado;setor@empresa.com.br;Analista;XYZ;;;;',
      'Setor inativo;inativo@empresa.com.br;Analista;OLD;;;;',
      'E-mail ruim;nao-e-email;Analista;TI;;;;',
      'Matrícula usada;mat@empresa.com.br;Analista;TI;NX-1001;;;',
      'Carla Dias;carla@empresa.com.br;Analista;Operações e Logística;;;;',
    ]),
    { employees: [admin], departments: departamentos, hoje: HOJE }
  );

  it('conta prontas, duplicadas e erros sem descartar o resto', () => {
    expect(contarPlano(plano.linhas)).toEqual({ prontas: 3, duplicadas: 3, erros: 4 });
    expect(plano.linhas.map((l) => l.situacao)).toEqual([
      'pronta',
      'pronta',
      'duplicada',
      'duplicada',
      'erro',
      'erro',
      'erro',
      'erro',
      'duplicada',
      'pronta',
    ]);
  });

  it('duplicado lista o motivo e nunca traz dados para sobrescrever', () => {
    const dup = plano.linhas.filter((l) => l.situacao === 'duplicada');
    expect(dup[0].motivo).toContain('já cadastrado');
    expect(dup[1].motivo).toContain('repetido no arquivo (linha 2)');
    expect(dup[2].motivo).toContain('matrícula NX-1001');
    expect(dup.every((l) => l.dados === undefined)).toBe(true);
  });

  it('erro por linha diz o que falta; setor pelo nome exato resolve pelo código', () => {
    expect(plano.linhas[4].motivo).toContain('cargo');
    expect(plano.linhas[5].motivo).toContain('não existe');
    expect(plano.linhas[6].motivo).toContain('inativo');
    expect(plano.linhas[9].dados?.setorId).toBe('dep-ops');
    expect(plano.linhas[9].resumo).toContain('(OPS)');
  });

  it('pessoa pronta entra ativa, colaborador, sem login; matrícula automática não repete', () => {
    const ana = plano.linhas[0].dados!;
    expect(ana).toMatchObject({ status: 'ativo', role: 'colaborador', tipoVinculo: 'colaborador', dataAdmissao: '2026-01-02' });
    expect(ana.temLogin).toBeUndefined();
    expect(ana.matricula).toBe('NX-1002');
    expect(plano.linhas[1].dados?.dataAdmissao).toBe(HOJE);
  });

  it('cruzando módulos: importadas contam igual em Colaboradores, assentos e setores; Equipe não fecha', () => {
    const importadas = plano.linhas
      .filter((l) => l.situacao === 'pronta')
      .map((l, i) => ({ ...l.dados!, id: `emp-nova-${i}`, temLogin: false }) as Employee);
    const todas = [admin, ...importadas];
    expect(totalPessoasDaBase(todas)).toBe(4);
    expect(pessoasDaBase(todas).filter((p) => p.setorId === 'dep-ti')).toHaveLength(2);
    expect(equipeConfigurada(todas)).toBe(false);
  });

  it('gestor do arquivo grava antes; ciclo e gestor ausente são erro da linha', () => {
    const ordem = ordemDeGravacaoPessoas(plano.linhas);
    expect(ordem.map((l) => l.dados?.nome)).toEqual(['Ana Clara', 'Bruno Santos', 'Carla Dias']);

    const ciclo = planejarPessoas(
      csvPessoas([
        'A;a@empresa.com.br;Analista;TI;;b@empresa.com.br;;',
        'B;b@empresa.com.br;Analista;TI;;a@empresa.com.br;;',
        'C;c@empresa.com.br;Analista;TI;;ninguem@empresa.com.br;;',
        'D;d@empresa.com.br;Analista;TI;;a@empresa.com.br;;',
      ]),
      { employees: [admin], departments: departamentos, hoje: HOJE }
    );
    expect(ciclo.linhas.map((l) => l.situacao)).toEqual(['erro', 'erro', 'erro', 'erro']);
    expect(ciclo.linhas[0].motivo).toContain('ciclo');
    expect(ciclo.linhas[2].motivo).toContain('não está no cadastro nem neste arquivo');
    expect(ciclo.linhas[3].motivo).toContain('não entra nesta importação');
  });

  it('arquivo sem coluna obrigatória é erro do arquivo, nada entra', () => {
    const p = planejarPessoas(tabelaDeCsv('nome;email\nAna;ana@empresa.com.br'), {
      employees: [admin],
      departments: departamentos,
      hoje: HOJE,
    });
    expect(p.erroArquivo).toContain('cargo');
    expect(p.linhas).toEqual([]);
  });

  it('desligada com o mesmo e-mail é duplicada listada, não reativada pela importação', () => {
    const desligada = pessoa({ id: 'emp-ex', nome: 'Ex', email: 'ex@empresa.com.br', status: 'desligado', role: 'colaborador' });
    const p = planejarPessoas(csvPessoas(['Ex de volta;ex@empresa.com.br;Analista;TI;;;;']), {
      employees: [admin, desligada],
      departments: departamentos,
      hoje: HOJE,
    });
    expect(p.linhas[0].situacao).toBe('duplicada');
    expect(p.linhas[0].motivo).toContain('desligada');
  });
});

const ativo = (extra: Partial<Asset>): Asset =>
  ({
    id: 'ast-1',
    tag: 'PAT-0001',
    nome: 'Notebook Dell',
    categoria: 'hardware',
    marca: 'Dell',
    modelo: 'Latitude',
    serialNumber: 'SERIE1',
    localizacaoFisica: 'Estoque de T.I.',
    status: 'disponivel',
    fiscal: { numeroNF: '', chaveAcesso44: '', valorCompra: 0, fornecedor: '', dataAquisicao: '2026-01-01', dataGarantia: '' },
    historicoCustodia: [],
    historicoManutencao: [],
    ...extra,
  }) as Asset;

const csvEquipamentos = (linhas: string[]) =>
  tabelaDeCsv(
    [
      'patrimonio;tipo;categoria;marca;modelo;numero_serie;setor_codigo;responsavel_email;local;uso_geral;valor_compra;data_aquisicao;fornecedor',
      ...linhas,
    ].join('\n')
  );

const baseEquipamentos = {
  assets: [ativo({})],
  employees: [admin, pessoa({ id: 'emp-ana', nome: 'Ana Clara', email: 'ana@empresa.com.br', role: 'colaborador', temLogin: false })],
  departments: departamentos,
  fornecedores: [{ id: 'forn-1', nome: 'Loja de Informática', ativo: true }],
  padraoTag: { prefixo: 'PAT-', digitos: 4 },
  hoje: HOJE,
};

describe('Lote 2 · importar equipamentos: tag, duplicado, custódia e uso geral', () => {
  const plano = planejarEquipamentos(
    csvEquipamentos([
      ';Notebook;Computadores;Dell;Latitude 5430;ABC123;TI;ana@empresa.com.br;;não;4.500,00;10/01/2026;Loja de Informática',
      ';Monitor;Periféricos;LG;24MP400;XYZ987;ADM;;;não;899,90;;',
      'PAT-0001;Notebook;Computadores;Dell;Latitude;OUTRA1;TI;;;não;;;',
      ';Notebook;Computadores;HP;ProBook;SERIE1;TI;;;não;;;',
      ';Notebook;Computadores;HP;ProBook;ABC123;TI;;;não;;;',
      ';Mouse;Periféricos;Logitech;M90;;ADM;;;não;;;',
      ';Notebook;Computadores;;Latitude;SEM-MARCA;TI;;;não;;;',
      ';Notebook;Computadores;Dell;Latitude;;TI;;;não;;;',
      ';TV;Infraestrutura;Samsung;Crystal 55;TV001;ADM;;Sala de reunião 2;sim;2.799,00;;',
      ';Switch;;Cisco;SG350;SW001;TI;;Rack principal;;1.200,00;;',
      ';Notebook;Computadores;Dell;Latitude;ZZZ999;TI;ninguem@empresa.com.br;;não;;;',
    ]),
    baseEquipamentos
  );

  it('prontas, duplicadas e erros por linha', () => {
    expect(contarPlano(plano.linhas)).toEqual({ prontas: 5, duplicadas: 3, erros: 3 });
  });

  it('tag automática segue o padrão da empresa e a sequência do arquivo', () => {
    const tags = plano.linhas.filter((l) => l.situacao === 'pronta').map((l) => l.dados?.tag);
    expect(tags).toEqual(['PAT-0002', 'PAT-0003', 'PAT-0004', 'PAT-0005', 'PAT-0006']);
  });

  it('duplicado de patrimônio e de série pula e lista, nunca sobrescreve', () => {
    expect(plano.linhas[2].motivo).toContain('patrimônio (tag) PAT-0001');
    expect(plano.linhas[3].motivo).toContain('número de série SERIE1');
    expect(plano.linhas[4].motivo).toContain('número de série ABC123');
    expect(plano.linhas.slice(2, 5).every((l) => l.dados === undefined)).toBe(true);
  });

  it('entrega na importação igual ao manual: em uso, posse, histórico e nome da máquina', () => {
    const nb = plano.linhas[0].dados!;
    expect(nb).toMatchObject({
      status: 'em_uso',
      custodianteId: 'emp-ana',
      localizacaoFisica: 'Home Office / Em posse de Ana Clara',
      dataEntregaAtual: HOJE,
      sistemaOperacional: 'Windows 11 Pro 64-bit',
      fornecedorId: 'forn-1',
    });
    expect(nb.historicoCustodia).toHaveLength(1);
    expect(nb.customFields?.nomeMaquina).toBe('PAT-0002');
    expect(nb.customFields?.tipoEquipamento).toBe('Notebook');
    expect(nb.fiscal).toMatchObject({ valorCompra: 4500, dataAquisicao: '2026-01-10', dataGarantia: '2027-01-10' });
  });

  it('linha sem data de compra não ganha data nem garantia inventadas, e a prévia avisa (A2-01)', () => {
    const monitor = plano.linhas[1];
    expect(monitor.dados!.fiscal).toMatchObject({ valorCompra: 899.9, dataAquisicao: '', dataGarantia: '' });
    expect(monitor.aviso).toContain('Sem data de compra');
    expect(plano.linhas[0].aviso || '').not.toContain('Sem data de compra');
  });

  it('estoque, uso geral e categoria inferida do tipo', () => {
    const monitor = plano.linhas[1].dados!;
    expect(monitor).toMatchObject({ status: 'disponivel', localizacaoFisica: 'Estoque de T.I.' });
    expect(monitor.usoGeral).toBeUndefined();
    const tv = plano.linhas[8].dados!;
    expect(tv).toMatchObject({ categoria: 'rede', usoGeral: true, status: 'em_uso', localizacaoFisica: 'Sala de reunião 2' });
    const sw = plano.linhas[9].dados!;
    expect(sw.categoria).toBe('rede');
    expect(sw.usoGeral).toBe(true);
  });

  it('série opcional no periférico simples; obrigatória no notebook; marca obrigatória', () => {
    expect(plano.linhas[5].situacao).toBe('pronta');
    expect(plano.linhas[6].motivo).toContain('marca');
    expect(plano.linhas[7].motivo).toContain('número de série');
    expect(plano.linhas[10].motivo).toContain('importe as pessoas antes');
  });

  it('cruzando módulos: contagem rotulada do Lote 1 bate com o importado', () => {
    const importados = plano.linhas
      .filter((l) => l.situacao === 'pronta')
      .map((l, i) => ({ ...l.dados!, id: `ast-novo-${i}` }) as Asset);
    const contagem = contagemEquipamentos([...baseEquipamentos.assets, ...importados]);
    expect(contagem).toMatchObject({ cadastrados: 6, vigentes: 6, baixados: 0, emUso: 3, disponiveis: 3, usoGeral: 2, comPessoa: 1 });
    expect(ROTULO_CONTAGEM_EQUIPAMENTOS.vigentes).toContain('sem baixados, sem software');
  });

  it('uso geral com responsável e uso geral sem local são erro; software aponta o importador certo', () => {
    const p = planejarEquipamentos(
      csvEquipamentos([
        ';TV;Infraestrutura;Samsung;Crystal;TV002;ADM;ana@empresa.com.br;Sala 1;sim;;;',
        ';TV;Infraestrutura;Samsung;Crystal;TV003;ADM;;;sim;;;',
        ';Microsoft 365;Software;Microsoft;;LIC1;TI;;;não;;;',
        ';Notebook;Periféricos;Dell;Latitude;NB001;TI;;;não;;;',
      ]),
      baseEquipamentos
    );
    expect(p.linhas.map((l) => l.situacao)).toEqual(['erro', 'erro', 'erro', 'erro']);
    expect(p.linhas[0].motivo).toContain('uso geral');
    expect(p.linhas[1].motivo).toContain('precisa do local');
    expect(p.linhas[2].motivo).toContain('Softwares e licenças');
    expect(p.linhas[3].motivo).toContain('é de Computadores');
  });

  it('sem padrão de tag, a automática segue a maior tag + 1', () => {
    const p = planejarEquipamentos(csvEquipamentos([';Monitor;Periféricos;LG;24;MON1;ADM;;;não;;;']), {
      ...baseEquipamentos,
      padraoTag: null,
    });
    expect(p.linhas[0].dados?.tag).toBe('PAT-0002');
  });

  it('segundo computador da mesma pessoa avisa na prévia, sem impedir', () => {
    const comNb = {
      ...baseEquipamentos,
      assets: [ativo({ id: 'ast-ana', tag: 'PAT-0010', custodianteId: 'emp-ana', status: 'em_uso' })],
    };
    const p = planejarEquipamentos(
      csvEquipamentos([';Notebook;Computadores;Dell;Latitude;NB777;TI;ana@empresa.com.br;;não;;;']),
      comNb
    );
    expect(p.linhas[0].situacao).toBe('pronta');
    expect(p.linhas[0].aviso).toContain('já tem um computador');
  });
});

// .xlsx de verdade (zip mínimo gerado aqui) lido pela biblioteca que a tela
// usa: prova que CSV e Excel chegam ao mesmo planejador.
describe('Lote 2 · arquivo Excel (.xlsx) de verdade', () => {
  const crc32 = (buf: Buffer) => {
    let tabela = crc32.tabela;
    if (!tabela) {
      tabela = Array.from({ length: 256 }, (_, n) => {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        return c >>> 0;
      });
      crc32.tabela = tabela;
    }
    let c = 0xffffffff;
    for (const b of buf) c = tabela[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  crc32.tabela = undefined as number[] | undefined;

  const zip = (arquivos: Record<string, string>): Buffer => {
    const partes: Buffer[] = [];
    const central: Buffer[] = [];
    let desloc = 0;
    for (const [nome, conteudo] of Object.entries(arquivos)) {
      const dados = Buffer.from(conteudo, 'utf8');
      const nomeBuf = Buffer.from(nome, 'utf8');
      const crc = crc32(dados);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(dados.length, 18);
      local.writeUInt32LE(dados.length, 22);
      local.writeUInt16LE(nomeBuf.length, 26);
      partes.push(local, nomeBuf, dados);
      const dir = Buffer.alloc(46);
      dir.writeUInt32LE(0x02014b50, 0);
      dir.writeUInt16LE(20, 4);
      dir.writeUInt16LE(20, 6);
      dir.writeUInt32LE(crc, 16);
      dir.writeUInt32LE(dados.length, 20);
      dir.writeUInt32LE(dados.length, 24);
      dir.writeUInt16LE(nomeBuf.length, 28);
      dir.writeUInt32LE(desloc, 42);
      central.push(dir, nomeBuf);
      desloc += local.length + nomeBuf.length + dados.length;
    }
    const fim = Buffer.alloc(22);
    const tamanhoCentral = central.reduce((s, b) => s + b.length, 0);
    fim.writeUInt32LE(0x06054b50, 0);
    fim.writeUInt16LE(Object.keys(arquivos).length, 8);
    fim.writeUInt16LE(Object.keys(arquivos).length, 10);
    fim.writeUInt32LE(tamanhoCentral, 12);
    fim.writeUInt32LE(desloc, 16);
    return Buffer.concat([...partes, ...central, fim]);
  };

  it('lê a aba, mantém número como número e planeja igual ao CSV', async () => {
    const cel = (ref: string, v: string | number) =>
      typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
    const linha = (n: number, valores: (string | number)[]) =>
      `<row r="${n}">${valores.map((v, i) => cel(`${String.fromCharCode(65 + i)}${n}`, v)).join('')}</row>`;
    const xlsx = zip({
      '[Content_Types].xml':
        '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
      '_rels/.rels':
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':
        '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Pessoas" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':
        '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${linha(1, ['nome', 'email', 'cargo', 'setor_codigo', 'matricula'])}${linha(2, ['Ana Clara', 'ana@empresa.com.br', 'Analista', 'TI', 1007])}</sheetData></worksheet>`,
    });
    const { default: readXlsxFile } = await import('read-excel-file/node');
    const abas = await readXlsxFile(xlsx);
    expect(abas).toHaveLength(1);
    const plano = planejarPessoas(tabelaDeMatriz(abas[0].data), {
      employees: [admin],
      departments: departamentos,
      hoje: HOJE,
    });
    expect(plano.linhas[0].situacao).toBe('pronta');
    expect(plano.linhas[0].dados?.matricula).toBe('1007');
  });
});
