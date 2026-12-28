export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      aceites_termos: {
        Row: {
          aceito_em: string
          auth_user_id: string | null
          conta_id: string
          contexto: string
          email: string | null
          id: number
          versao: string
        }
        ComputedFields: never
        Insert: {
          aceito_em?: string
          auth_user_id?: string | null
          conta_id: string
          contexto: string
          email?: string | null
          id?: number
          versao: string
        }
        Update: {
          aceito_em?: string
          auth_user_id?: string | null
          conta_id?: string
          contexto?: string
          email?: string | null
          id?: number
          versao?: string
        }
        Relationships: [
          {
            foreignKeyName: "aceites_termos_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      ativo_anexos: {
        Row: {
          ativo_id: string
          baixa_id: string | null
          caminho: string
          categoria: string
          criado_em: string
          criado_por: string | null
          empresa_id: string
          id: string
          manutencao_id: string | null
          nome: string
          tamanho: number | null
          tipo: string | null
        }
        ComputedFields: never
        Insert: {
          ativo_id: string
          baixa_id?: string | null
          caminho: string
          categoria: string
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          id?: string
          manutencao_id?: string | null
          nome: string
          tamanho?: number | null
          tipo?: string | null
        }
        Update: {
          ativo_id?: string
          baixa_id?: string | null
          caminho?: string
          categoria?: string
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          id?: string
          manutencao_id?: string | null
          nome?: string
          tamanho?: number | null
          tipo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ativo_anexos_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_anexos_baixa_id_fkey"
            columns: ["baixa_id"]
            isOneToOne: false
            referencedRelation: "ativo_baixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_anexos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_anexos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_anexos_manutencao_id_fkey"
            columns: ["manutencao_id"]
            isOneToOne: false
            referencedRelation: "manutencoes"
            referencedColumns: ["id"]
          },
        ]
      }
      ativo_baixas: {
        Row: {
          ativo_id: string
          criado_em: string
          criado_por: string | null
          data_baixa: string
          destinatario: string | null
          destino: string
          documento: string | null
          empresa_id: string
          estornada_em: string | null
          estornada_por: string | null
          id: string
          motivo: string
          motivo_estorno: string | null
          observacoes: string | null
          valor_venda: number | null
        }
        ComputedFields: never
        Insert: {
          ativo_id: string
          criado_em?: string
          criado_por?: string | null
          data_baixa?: string
          destinatario?: string | null
          destino: string
          documento?: string | null
          empresa_id?: string
          estornada_em?: string | null
          estornada_por?: string | null
          id?: string
          motivo: string
          motivo_estorno?: string | null
          observacoes?: string | null
          valor_venda?: number | null
        }
        Update: {
          ativo_id?: string
          criado_em?: string
          criado_por?: string | null
          data_baixa?: string
          destinatario?: string | null
          destino?: string
          documento?: string | null
          empresa_id?: string
          estornada_em?: string | null
          estornada_por?: string | null
          id?: string
          motivo?: string
          motivo_estorno?: string | null
          observacoes?: string | null
          valor_venda?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ativo_baixas_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_baixas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_baixas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativo_baixas_estornada_por_fkey"
            columns: ["estornada_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      ativos: {
        Row: {
          categoria: string
          created_at: string
          custodiante_id: string | null
          custom_fields: Json | null
          data_entrega_atual: string | null
          empresa_id: string
          fiscal: Json | null
          fornecedor_id: string | null
          grupo_depreciacao: string | null
          id: string
          local_id: string | null
          localizacao_fisica: string
          marca: string
          modelo: string
          natureza: string | null
          natureza_manual: boolean
          natureza_motivo: string | null
          nome: string
          observacoes: string | null
          pedido_id: string | null
          serial_number: string | null
          setor_id: string | null
          sistema_operacional: string | null
          status: string
          tag: string
          unidade_id: string | null
          uso_geral: boolean
        }
        ComputedFields: never
        Insert: {
          categoria: string
          created_at?: string
          custodiante_id?: string | null
          custom_fields?: Json | null
          data_entrega_atual?: string | null
          empresa_id?: string
          fiscal?: Json | null
          fornecedor_id?: string | null
          grupo_depreciacao?: string | null
          id: string
          local_id?: string | null
          localizacao_fisica: string
          marca: string
          modelo: string
          natureza?: string | null
          natureza_manual?: boolean
          natureza_motivo?: string | null
          nome: string
          observacoes?: string | null
          pedido_id?: string | null
          serial_number?: string | null
          setor_id?: string | null
          sistema_operacional?: string | null
          status: string
          tag: string
          unidade_id?: string | null
          uso_geral?: boolean
        }
        Update: {
          categoria?: string
          created_at?: string
          custodiante_id?: string | null
          custom_fields?: Json | null
          data_entrega_atual?: string | null
          empresa_id?: string
          fiscal?: Json | null
          fornecedor_id?: string | null
          grupo_depreciacao?: string | null
          id?: string
          local_id?: string | null
          localizacao_fisica?: string
          marca?: string
          modelo?: string
          natureza?: string | null
          natureza_manual?: boolean
          natureza_motivo?: string | null
          nome?: string
          observacoes?: string | null
          pedido_id?: string | null
          serial_number?: string | null
          setor_id?: string | null
          sistema_operacional?: string | null
          status?: string
          tag?: string
          unidade_id?: string | null
          uso_geral?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ativos_custodiante_id_fkey"
            columns: ["custodiante_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_local_id_fkey"
            columns: ["local_id"]
            isOneToOne: false
            referencedRelation: "locais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      ativos_segredos: {
        Row: {
          ativo_id: string
          bitlocker_key: string | null
          empresa_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo_id: string
          bitlocker_key?: string | null
          empresa_id?: string
          updated_at?: string
        }
        Update: {
          ativo_id?: string
          bitlocker_key?: string | null
          empresa_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ativos_segredos_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: true
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ativos_segredos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos_assinatura: {
        Row: {
          conta_id: string
          criado_em: string
          destinatarios: string[]
          enviado_em: string | null
          id: number
          referencia: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          conta_id: string
          criado_em?: string
          destinatarios?: string[]
          enviado_em?: string | null
          id?: number
          referencia: string
          tipo: string
        }
        Update: {
          conta_id?: string
          criado_em?: string
          destinatarios?: string[]
          enviado_em?: string | null
          id?: number
          referencia?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_assinatura_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_eventos: {
        Row: {
          acao: string
          antes: Json | null
          depois: Json | null
          em: string
          empresa_id: string
          entidade: string
          id: number
          por: string | null
          registro: string
        }
        ComputedFields: never
        Insert: {
          acao: string
          antes?: Json | null
          depois?: Json | null
          em?: string
          empresa_id?: string
          entidade: string
          id?: never
          por?: string | null
          registro: string
        }
        Update: {
          acao?: string
          antes?: Json | null
          depois?: Json | null
          em?: string
          empresa_id?: string
          entidade?: string
          id?: never
          por?: string | null
          registro?: string
        }
        Relationships: [
          {
            foreignKeyName: "cadastro_eventos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastros_site: {
        Row: {
          conta_id: string | null
          criado_em: string
          email: string
          id: number
          ip_hash: string
        }
        ComputedFields: never
        Insert: {
          conta_id?: string | null
          criado_em?: string
          email: string
          id?: number
          ip_hash: string
        }
        Update: {
          conta_id?: string | null
          criado_em?: string
          email?: string
          id?: number
          ip_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "cadastros_site_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      catalogo_itens: {
        Row: {
          ativo: boolean
          created_at: string
          descricao: string | null
          empresa_id: string
          id: string
          nome: string
          ordem: number
          sugerido_onboarding: boolean
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          empresa_id?: string
          id?: string
          nome: string
          ordem?: number
          sugerido_onboarding?: boolean
          tipo: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          descricao?: string | null
          empresa_id?: string
          id?: string
          nome?: string
          ordem?: number
          sugerido_onboarding?: boolean
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "catalogo_itens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_eventos: {
        Row: {
          autor_id: string | null
          autor_nome: string | null
          chamado_id: string
          criado_em: string
          de: string | null
          detalhe: string | null
          empresa_id: string
          id: string
          para: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          autor_id?: string | null
          autor_nome?: string | null
          chamado_id: string
          criado_em?: string
          de?: string | null
          detalhe?: string | null
          empresa_id?: string
          id?: string
          para?: string | null
          tipo: string
        }
        Update: {
          autor_id?: string | null
          autor_nome?: string | null
          chamado_id?: string
          criado_em?: string
          de?: string | null
          detalhe?: string | null
          empresa_id?: string
          id?: string
          para?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_eventos_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_eventos_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_eventos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      chamado_mensagens: {
        Row: {
          anexos: Json | null
          autor_id: string
          autor_nome: string
          autor_papel: string
          chamado_id: string
          data_envio: string
          eh_nota_interna: boolean
          empresa_id: string
          id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          anexos?: Json | null
          autor_id: string
          autor_nome: string
          autor_papel: string
          chamado_id: string
          data_envio?: string
          eh_nota_interna?: boolean
          empresa_id?: string
          id: string
          texto: string
        }
        Update: {
          anexos?: Json | null
          autor_id?: string
          autor_nome?: string
          autor_papel?: string
          chamado_id?: string
          data_envio?: string
          eh_nota_interna?: boolean
          empresa_id?: string
          id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamado_mensagens_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_mensagens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamado_mensagens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      chamados: {
        Row: {
          aguardando_motivo: string | null
          anexos: Json | null
          anotacoes_processo: string | null
          ativo_id: string | null
          avaliacao: number | null
          avaliacao_comentario: string | null
          cancelado_por: string | null
          cancelamento_detalhe: string | null
          cancelamento_motivo: string | null
          categoria: string
          codigo: string
          colaborador_id: string | null
          data_atualizacao: string
          data_criacao: string
          descricao: string
          empresa_id: string
          id: string
          linha_id: string | null
          offboarding: Json | null
          onboarding: Json | null
          primeira_resposta_em: string | null
          prioridade: string
          reaberturas: number
          resolucao_causa: string | null
          resolucao_proximo_passo: string | null
          resolucao_solucao: string | null
          solucao_anterior: Json | null
          resolucao_tempo_min: number | null
          resolucao_tipo: string | null
          resolvido_em: string | null
          resolvido_por: string | null
          software_id: string | null
          software_nome: string | null
          solicitante_cargo: string
          solicitante_email: string
          solicitante_id: string
          solicitante_nome: string
          solicitante_setor_nome: string
          status: string
          tecnico_responsavel_id: string | null
          tecnico_responsavel_nome: string | null
          tipo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          aguardando_motivo?: string | null
          anexos?: Json | null
          anotacoes_processo?: string | null
          ativo_id?: string | null
          avaliacao?: number | null
          avaliacao_comentario?: string | null
          cancelado_por?: string | null
          cancelamento_detalhe?: string | null
          cancelamento_motivo?: string | null
          categoria: string
          codigo: string
          colaborador_id?: string | null
          data_atualizacao?: string
          data_criacao?: string
          descricao: string
          empresa_id?: string
          id: string
          linha_id?: string | null
          offboarding?: Json | null
          onboarding?: Json | null
          primeira_resposta_em?: string | null
          prioridade: string
          reaberturas?: number
          resolucao_causa?: string | null
          resolucao_proximo_passo?: string | null
          resolucao_solucao?: string | null
          solucao_anterior?: Json | null
          resolucao_tempo_min?: number | null
          resolucao_tipo?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          software_id?: string | null
          software_nome?: string | null
          solicitante_cargo: string
          solicitante_email: string
          solicitante_id: string
          solicitante_nome: string
          solicitante_setor_nome: string
          status: string
          tecnico_responsavel_id?: string | null
          tecnico_responsavel_nome?: string | null
          tipo: string
          titulo: string
        }
        Update: {
          aguardando_motivo?: string | null
          anexos?: Json | null
          anotacoes_processo?: string | null
          ativo_id?: string | null
          avaliacao?: number | null
          avaliacao_comentario?: string | null
          cancelado_por?: string | null
          cancelamento_detalhe?: string | null
          cancelamento_motivo?: string | null
          categoria?: string
          codigo?: string
          colaborador_id?: string | null
          data_atualizacao?: string
          data_criacao?: string
          descricao?: string
          empresa_id?: string
          id?: string
          linha_id?: string | null
          offboarding?: Json | null
          onboarding?: Json | null
          primeira_resposta_em?: string | null
          prioridade?: string
          reaberturas?: number
          resolucao_causa?: string | null
          resolucao_proximo_passo?: string | null
          resolucao_solucao?: string | null
          solucao_anterior?: Json | null
          resolucao_tempo_min?: number | null
          resolucao_tipo?: string | null
          resolvido_em?: string | null
          resolvido_por?: string | null
          software_id?: string | null
          software_nome?: string | null
          solicitante_cargo?: string
          solicitante_email?: string
          solicitante_id?: string
          solicitante_nome?: string
          solicitante_setor_nome?: string
          status?: string
          tecnico_responsavel_id?: string | null
          tecnico_responsavel_nome?: string | null
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "chamados_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_cancelado_por_fkey"
            columns: ["cancelado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_linha_id_fkey"
            columns: ["linha_id"]
            isOneToOne: false
            referencedRelation: "linhas_telefonicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_resolvido_por_fkey"
            columns: ["resolvido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_software_id_fkey"
            columns: ["software_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_solicitante_id_fkey"
            columns: ["solicitante_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chamados_tecnico_responsavel_id_fkey"
            columns: ["tecnico_responsavel_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      colaborador_recursos: {
        Row: {
          catalogo_id: string | null
          chamado_concessao: string | null
          chamado_encerramento: string | null
          colaborador_id: string
          concedido_em: string
          concedido_por: string | null
          empresa_id: string
          encerrado_em: string | null
          encerrado_por: string | null
          id: string
          identificador: string | null
          nome: string
          observacao: string | null
          status: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          catalogo_id?: string | null
          chamado_concessao?: string | null
          chamado_encerramento?: string | null
          colaborador_id: string
          concedido_em?: string
          concedido_por?: string | null
          empresa_id?: string
          encerrado_em?: string | null
          encerrado_por?: string | null
          id?: string
          identificador?: string | null
          nome: string
          observacao?: string | null
          status?: string
          tipo: string
        }
        Update: {
          catalogo_id?: string | null
          chamado_concessao?: string | null
          chamado_encerramento?: string | null
          colaborador_id?: string
          concedido_em?: string
          concedido_por?: string | null
          empresa_id?: string
          encerrado_em?: string | null
          encerrado_por?: string | null
          id?: string
          identificador?: string | null
          nome?: string
          observacao?: string | null
          status?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "colaborador_recursos_catalogo_id_fkey"
            columns: ["catalogo_id"]
            isOneToOne: false
            referencedRelation: "catalogo_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaborador_recursos_chamado_concessao_fkey"
            columns: ["chamado_concessao"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaborador_recursos_chamado_encerramento_fkey"
            columns: ["chamado_encerramento"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaborador_recursos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaborador_recursos_concedido_por_fkey"
            columns: ["concedido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaborador_recursos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaborador_recursos_encerrado_por_fkey"
            columns: ["encerrado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      colaboradores: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          cargo: string
          created_at: string
          data_admissao: string
          email: string
          empresa_id: string
          gestor_id: string | null
          id: string
          matricula: string
          nome: string
          role: string
          setor_id: string | null
          status: string
          telefone: string | null
          tipo_vinculo: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          cargo: string
          created_at?: string
          data_admissao: string
          email: string
          empresa_id?: string
          gestor_id?: string | null
          id: string
          matricula: string
          nome: string
          role?: string
          setor_id?: string | null
          status: string
          telefone?: string | null
          tipo_vinculo?: string
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          cargo?: string
          created_at?: string
          data_admissao?: string
          email?: string
          empresa_id?: string
          gestor_id?: string | null
          id?: string
          matricula?: string
          nome?: string
          role?: string
          setor_id?: string | null
          status?: string
          telefone?: string | null
          tipo_vinculo?: string
        }
        Relationships: [
          {
            foreignKeyName: "colaboradores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "colaboradores_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_colaborador_gestor"
            columns: ["gestor_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      configuracoes_empresa: {
        Row: {
          boas_vindas_em: string | null
          campos_personalizados: Json | null
          cep: string
          cidade_uf: string
          cnpj: string
          doc_devolucao: NonNullable<Json>
          doc_entrega: NonNullable<Json>
          dominios_confirmados: boolean
          dominios_email: string[]
          email_ti: string
          empresa_id: string
          endereco: string
          id: string
          logo_url: string | null
          nome_fantasia: string
          padrao_email: string
          padrao_tag: Json | null
          premissas_financeiras: NonNullable<Json>
          razao_social: string
          site: string | null
          sla: Json | null
          telefone_ti: string
          termo_exige: Json | null
          texto_termo_devolucao: string
          texto_termo_entrega: string
          updated_at: string
          vida_util: Json | null
        }
        ComputedFields: never
        Insert: {
          boas_vindas_em?: string | null
          campos_personalizados?: Json | null
          cep: string
          cidade_uf: string
          cnpj: string
          doc_devolucao?: NonNullable<Json>
          doc_entrega?: NonNullable<Json>
          dominios_confirmados?: boolean
          dominios_email?: string[]
          email_ti: string
          empresa_id?: string
          endereco: string
          id?: string
          logo_url?: string | null
          nome_fantasia: string
          padrao_email?: string
          padrao_tag?: Json | null
          premissas_financeiras?: NonNullable<Json>
          razao_social: string
          site?: string | null
          sla?: Json | null
          telefone_ti: string
          termo_exige?: Json | null
          texto_termo_devolucao: string
          texto_termo_entrega: string
          updated_at?: string
          vida_util?: Json | null
        }
        Update: {
          boas_vindas_em?: string | null
          campos_personalizados?: Json | null
          cep?: string
          cidade_uf?: string
          cnpj?: string
          doc_devolucao?: NonNullable<Json>
          doc_entrega?: NonNullable<Json>
          dominios_confirmados?: boolean
          dominios_email?: string[]
          email_ti?: string
          empresa_id?: string
          endereco?: string
          id?: string
          logo_url?: string | null
          nome_fantasia?: string
          padrao_email?: string
          padrao_tag?: Json | null
          premissas_financeiras?: NonNullable<Json>
          razao_social?: string
          site?: string | null
          sla?: Json | null
          telefone_ti?: string
          termo_exige?: Json | null
          texto_termo_devolucao?: string
          texto_termo_entrega?: string
          updated_at?: string
          vida_util?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "configuracoes_empresa_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      conta_admins: {
        Row: {
          auth_user_id: string
          conta_id: string
          criado_em: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          conta_id: string
          criado_em?: string
        }
        Update: {
          auth_user_id?: string
          conta_id?: string
          criado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "conta_admins_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      contadores: {
        Row: {
          empresa_id: string
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          empresa_id: string
          tipo: string
          valor?: number
        }
        Update: {
          empresa_id?: string
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "contadores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      contas: {
        Row: {
          anotacoes: string | null
          bairro: string | null
          cep: string | null
          cidade: string | null
          cnpj: string | null
          complemento: string | null
          contratado_em: string | null
          criada_em: string
          desconto_pct: number
          dominio: string | null
          email: string | null
          endereco: string | null
          financeiro_email: string | null
          financeiro_nome: string | null
          financeiro_telefone: string | null
          id: string
          minimo_contratado: number | null
          motivo: string | null
          nome: string
          numero: string | null
          origem: string
          origem_comercial: string | null
          pago_ate: string | null
          plano: string
          preco_contratado: number | null
          responsavel: string | null
          situacao: string
          situacao_antes: string | null
          situacao_em: string | null
          telefone: string | null
          termos_aceitos_em: string | null
          termos_versao: string | null
          teste_ate: string | null
          uf: string | null
        }
        ComputedFields: never
        Insert: {
          anotacoes?: string | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          complemento?: string | null
          contratado_em?: string | null
          criada_em?: string
          desconto_pct?: number
          dominio?: string | null
          email?: string | null
          endereco?: string | null
          financeiro_email?: string | null
          financeiro_nome?: string | null
          financeiro_telefone?: string | null
          id: string
          minimo_contratado?: number | null
          motivo?: string | null
          nome: string
          numero?: string | null
          origem?: string
          origem_comercial?: string | null
          pago_ate?: string | null
          plano?: string
          preco_contratado?: number | null
          responsavel?: string | null
          situacao?: string
          situacao_antes?: string | null
          situacao_em?: string | null
          telefone?: string | null
          termos_aceitos_em?: string | null
          termos_versao?: string | null
          teste_ate?: string | null
          uf?: string | null
        }
        Update: {
          anotacoes?: string | null
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          cnpj?: string | null
          complemento?: string | null
          contratado_em?: string | null
          criada_em?: string
          desconto_pct?: number
          dominio?: string | null
          email?: string | null
          endereco?: string | null
          financeiro_email?: string | null
          financeiro_nome?: string | null
          financeiro_telefone?: string | null
          id?: string
          minimo_contratado?: number | null
          motivo?: string | null
          nome?: string
          numero?: string | null
          origem?: string
          origem_comercial?: string | null
          pago_ate?: string | null
          plano?: string
          preco_contratado?: number | null
          responsavel?: string | null
          situacao?: string
          situacao_antes?: string | null
          situacao_em?: string | null
          telefone?: string | null
          termos_aceitos_em?: string | null
          termos_versao?: string | null
          teste_ate?: string | null
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contas_plano_fk"
            columns: ["plano"]
            isOneToOne: false
            referencedRelation: "planos"
            referencedColumns: ["id"]
          },
        ]
      }
      contatos_site: {
        Row: {
          atendido: boolean
          conta_id: string | null
          criado_em: string
          email: string
          empresa: string | null
          id: string
          mensagem: string | null
          nome: string
          telefone: string | null
        }
        ComputedFields: never
        Insert: {
          atendido?: boolean
          conta_id?: string | null
          criado_em?: string
          email: string
          empresa?: string | null
          id?: string
          mensagem?: string | null
          nome: string
          telefone?: string | null
        }
        Update: {
          atendido?: boolean
          conta_id?: string | null
          criado_em?: string
          email?: string
          empresa?: string | null
          id?: string
          mensagem?: string | null
          nome?: string
          telefone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contatos_site_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_anexos: {
        Row: {
          arquivo_caminho: string
          contrato_id: string
          criado_em: string
          criado_por: string | null
          descricao: string | null
          empresa_id: string
          id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          arquivo_caminho: string
          contrato_id: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          empresa_id?: string
          id?: string
          tipo?: string
        }
        Update: {
          arquivo_caminho?: string
          contrato_id?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          empresa_id?: string
          id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "contrato_anexos_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_anexos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_anexos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      contrato_itens: {
        Row: {
          ativo_id: string | null
          contrato_id: string
          empresa_id: string
          id: string
          licenca_id: string | null
          quantidade_contratada: number | null
        }
        ComputedFields: never
        Insert: {
          ativo_id?: string | null
          contrato_id: string
          empresa_id?: string
          id?: string
          licenca_id?: string | null
          quantidade_contratada?: number | null
        }
        Update: {
          ativo_id?: string | null
          contrato_id?: string
          empresa_id?: string
          id?: string
          licenca_id?: string | null
          quantidade_contratada?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contrato_itens_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_itens_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_itens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contrato_itens_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
        ]
      }
      contratos: {
        Row: {
          arquivo_caminho: string | null
          aviso_cancelamento_dias: number | null
          cartao_final: string | null
          categoria_despesa: string | null
          centro_custo: string | null
          contato_suporte: string | null
          criado_em: string
          criado_por: string | null
          departamento_id: string | null
          descricao: string
          detalhes: NonNullable<Json>
          dia_vencimento: number
          empresa_id: string
          encerrado_em: string | null
          encerrado_por: string | null
          encerramento_motivo: string | null
          fim: string | null
          forma_pagamento: string | null
          fornecedor_id: string
          id: string
          inicio: string
          moeda: string
          multa_cancelamento: string | null
          numero: string | null
          observacoes: string | null
          pagamento_titular: string | null
          periodicidade: string
          reajuste_indice: string | null
          reajuste_mes: number | null
          renovacao_automatica: boolean
          renovado_de: string | null
          responsavel_id: string | null
          sla: string | null
          status: string
          tipo: string
          unidade_id: string | null
          valor: number
          valor_moeda: number | null
        }
        ComputedFields: never
        Insert: {
          arquivo_caminho?: string | null
          aviso_cancelamento_dias?: number | null
          cartao_final?: string | null
          categoria_despesa?: string | null
          centro_custo?: string | null
          contato_suporte?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          descricao: string
          detalhes?: NonNullable<Json>
          dia_vencimento?: number
          empresa_id?: string
          encerrado_em?: string | null
          encerrado_por?: string | null
          encerramento_motivo?: string | null
          fim?: string | null
          forma_pagamento?: string | null
          fornecedor_id: string
          id?: string
          inicio: string
          moeda?: string
          multa_cancelamento?: string | null
          numero?: string | null
          observacoes?: string | null
          pagamento_titular?: string | null
          periodicidade?: string
          reajuste_indice?: string | null
          reajuste_mes?: number | null
          renovacao_automatica?: boolean
          renovado_de?: string | null
          responsavel_id?: string | null
          sla?: string | null
          status?: string
          tipo: string
          unidade_id?: string | null
          valor?: number
          valor_moeda?: number | null
        }
        Update: {
          arquivo_caminho?: string | null
          aviso_cancelamento_dias?: number | null
          cartao_final?: string | null
          categoria_despesa?: string | null
          centro_custo?: string | null
          contato_suporte?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          descricao?: string
          detalhes?: NonNullable<Json>
          dia_vencimento?: number
          empresa_id?: string
          encerrado_em?: string | null
          encerrado_por?: string | null
          encerramento_motivo?: string | null
          fim?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string
          id?: string
          inicio?: string
          moeda?: string
          multa_cancelamento?: string | null
          numero?: string | null
          observacoes?: string | null
          pagamento_titular?: string | null
          periodicidade?: string
          reajuste_indice?: string | null
          reajuste_mes?: number | null
          renovacao_automatica?: boolean
          renovado_de?: string | null
          responsavel_id?: string | null
          sla?: string | null
          status?: string
          tipo?: string
          unidade_id?: string | null
          valor?: number
          valor_moeda?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contratos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_encerrado_por_fkey"
            columns: ["encerrado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_renovado_de_fkey"
            columns: ["renovado_de"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      departamentos: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          descricao: string | null
          empresa_id: string
          id: string
          nome: string
          responsavel_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          created_at?: string
          descricao?: string | null
          empresa_id?: string
          id: string
          nome: string
          responsavel_id?: string | null
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string | null
          empresa_id?: string
          id?: string
          nome?: string
          responsavel_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "departamentos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      empresas: {
        Row: {
          conta_id: string
          criada_em: string
          id: string
          nome: string
          principal: boolean
          situacao: string
        }
        ComputedFields: never
        Insert: {
          conta_id: string
          criada_em?: string
          id: string
          nome: string
          principal?: boolean
          situacao?: string
        }
        Update: {
          conta_id?: string
          criada_em?: string
          id?: string
          nome?: string
          principal?: boolean
          situacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "empresas_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_itens: {
        Row: {
          ativo: boolean
          criado_em: string
          criado_por: string | null
          empresa_id: string
          fornecedor_id: string | null
          id: string
          localizacao: string | null
          marca: string | null
          minimo: number
          modelo: string | null
          nome: string
          observacoes: string | null
          quantidade: number
          tipo: string
          valor_unitario: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          fornecedor_id?: string | null
          id?: string
          localizacao?: string | null
          marca?: string | null
          minimo?: number
          modelo?: string | null
          nome: string
          observacoes?: string | null
          quantidade?: number
          tipo?: string
          valor_unitario?: number | null
        }
        Update: {
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          fornecedor_id?: string | null
          id?: string
          localizacao?: string | null
          marca?: string | null
          minimo?: number
          modelo?: string | null
          nome?: string
          observacoes?: string | null
          quantidade?: number
          tipo?: string
          valor_unitario?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "estoque_itens_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_itens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_itens_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      estoque_movimentos: {
        Row: {
          chamado_id: string | null
          colaborador_id: string | null
          criado_em: string
          criado_por: string | null
          empresa_id: string
          id: string
          item_id: string
          motivo: string | null
          quantidade: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          chamado_id?: string | null
          colaborador_id?: string | null
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          id?: string
          item_id: string
          motivo?: string | null
          quantidade: number
          tipo: string
        }
        Update: {
          chamado_id?: string | null
          colaborador_id?: string | null
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          id?: string
          item_id?: string
          motivo?: string | null
          quantidade?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "estoque_movimentos_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estoque_movimentos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "estoque_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      faturas: {
        Row: {
          arquivo_caminho: string | null
          ativo_id: string | null
          categoria_despesa: string | null
          competencia: string
          contrato_id: string | null
          criado_em: string
          criado_por: string | null
          departamento_id: string | null
          descricao: string | null
          empresa_id: string
          estorno_motivo: string | null
          forma_pagamento: string | null
          fornecedor_id: string | null
          id: string
          licenca_id: string | null
          linha_id: string | null
          moeda: string
          motivo_adicional: string | null
          natureza: string | null
          natureza_manual: boolean
          natureza_motivo: string | null
          numero_documento: string | null
          observacoes: string | null
          origem_geracao: string
          pago_em: string | null
          pedido_id: string | null
          status: string
          valor: number
          valor_moeda: number | null
          valor_pago: number | null
          vencimento: string
        }
        ComputedFields: never
        Insert: {
          arquivo_caminho?: string | null
          ativo_id?: string | null
          categoria_despesa?: string | null
          competencia: string
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          descricao?: string | null
          empresa_id?: string
          estorno_motivo?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          id?: string
          licenca_id?: string | null
          linha_id?: string | null
          moeda?: string
          motivo_adicional?: string | null
          natureza?: string | null
          natureza_manual?: boolean
          natureza_motivo?: string | null
          numero_documento?: string | null
          observacoes?: string | null
          origem_geracao?: string
          pago_em?: string | null
          pedido_id?: string | null
          status?: string
          valor: number
          valor_moeda?: number | null
          valor_pago?: number | null
          vencimento: string
        }
        Update: {
          arquivo_caminho?: string | null
          ativo_id?: string | null
          categoria_despesa?: string | null
          competencia?: string
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          descricao?: string | null
          empresa_id?: string
          estorno_motivo?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          id?: string
          licenca_id?: string | null
          linha_id?: string | null
          moeda?: string
          motivo_adicional?: string | null
          natureza?: string | null
          natureza_manual?: boolean
          natureza_motivo?: string | null
          numero_documento?: string | null
          observacoes?: string | null
          origem_geracao?: string
          pago_em?: string | null
          pedido_id?: string | null
          status?: string
          valor?: number
          valor_moeda?: number | null
          valor_pago?: number | null
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "faturas_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_linha_id_fkey"
            columns: ["linha_id"]
            isOneToOne: false
            referencedRelation: "linhas_telefonicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faturas_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      fornecedores: {
        Row: {
          agencia: string | null
          ativo: boolean
          banco: string | null
          cep: string | null
          chave_pix: string | null
          cidade: string | null
          cnpj: string | null
          conta: string | null
          contato: string | null
          criado_em: string
          criado_por: string | null
          email: string | null
          empresa_id: string
          endereco: string | null
          id: string
          nome: string
          observacoes: string | null
          site: string | null
          telefone: string | null
          tipo: string | null
          uf: string | null
        }
        ComputedFields: never
        Insert: {
          agencia?: string | null
          ativo?: boolean
          banco?: string | null
          cep?: string | null
          chave_pix?: string | null
          cidade?: string | null
          cnpj?: string | null
          conta?: string | null
          contato?: string | null
          criado_em?: string
          criado_por?: string | null
          email?: string | null
          empresa_id?: string
          endereco?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          site?: string | null
          telefone?: string | null
          tipo?: string | null
          uf?: string | null
        }
        Update: {
          agencia?: string | null
          ativo?: boolean
          banco?: string | null
          cep?: string | null
          chave_pix?: string | null
          cidade?: string | null
          cnpj?: string | null
          conta?: string | null
          contato?: string | null
          criado_em?: string
          criado_por?: string | null
          email?: string | null
          empresa_id?: string
          endereco?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          site?: string | null
          telefone?: string | null
          tipo?: string | null
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fornecedores_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fornecedores_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_custodia: {
        Row: {
          ativo_id: string
          colaborador_id: string
          colaborador_nome: string
          created_at: string
          data_devolucao: string | null
          data_entrega: string
          empresa_id: string
          id: string
          motivo_devolucao: string | null
          observacoes: string | null
          termo_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo_id: string
          colaborador_id: string
          colaborador_nome: string
          created_at?: string
          data_devolucao?: string | null
          data_entrega: string
          empresa_id?: string
          id: string
          motivo_devolucao?: string | null
          observacoes?: string | null
          termo_id?: string | null
        }
        Update: {
          ativo_id?: string
          colaborador_id?: string
          colaborador_nome?: string
          created_at?: string
          data_devolucao?: string | null
          data_entrega?: string
          empresa_id?: string
          id?: string
          motivo_devolucao?: string | null
          observacoes?: string | null
          termo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_custodia_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_custodia_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_custodia_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      imobilizado_config: {
        Row: {
          atualizado_em: string
          digitos: number
          empresa_id: string
          prefixo: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          digitos?: number
          empresa_id?: string
          prefixo?: string
        }
        Update: {
          atualizado_em?: string
          digitos?: number
          empresa_id?: string
          prefixo?: string
        }
        Relationships: [
          {
            foreignKeyName: "imobilizado_config_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: true
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      imobilizado_fechamentos: {
        Row: {
          ano: number
          empresa_id: string
          fechado_em: string
          fechado_por: string | null
          foto: NonNullable<Json>
          id: string
          reaberto_em: string | null
          reaberto_por: string | null
          reabertura_motivo: string | null
        }
        ComputedFields: never
        Insert: {
          ano: number
          empresa_id?: string
          fechado_em?: string
          fechado_por?: string | null
          foto: NonNullable<Json>
          id?: string
          reaberto_em?: string | null
          reaberto_por?: string | null
          reabertura_motivo?: string | null
        }
        Update: {
          ano?: number
          empresa_id?: string
          fechado_em?: string
          fechado_por?: string | null
          foto?: NonNullable<Json>
          id?: string
          reaberto_em?: string | null
          reaberto_por?: string | null
          reabertura_motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "imobilizado_fechamentos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizado_fechamentos_fechado_por_fkey"
            columns: ["fechado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizado_fechamentos_reaberto_por_fkey"
            columns: ["reaberto_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      imobilizados: {
        Row: {
          anexo_caminho: string | null
          anexo_nome: string | null
          baixa_data: string | null
          baixa_destino: string | null
          baixa_em: string | null
          baixa_motivo: string | null
          baixa_observacao: string | null
          baixa_por: string | null
          baixa_valor_venda: number | null
          chave_acesso: string | null
          criado_em: string
          criado_por: string | null
          data_compra: string | null
          descricao: string
          empresa_id: string
          estado: string
          fabricante: string | null
          fornecedor_id: string | null
          fornecedor_nome: string | null
          fotos: NonNullable<Json>
          garantia_ate: string | null
          id: string
          local_id: string
          lote_id: string | null
          numero_nf: string | null
          observacao: string | null
          setor_id: string | null
          situacao: string
          tag: string
          tipo: string
          valor_unitario: number | null
          vida_util_anos: number
        }
        ComputedFields: never
        Insert: {
          anexo_caminho?: string | null
          anexo_nome?: string | null
          baixa_data?: string | null
          baixa_destino?: string | null
          baixa_em?: string | null
          baixa_motivo?: string | null
          baixa_observacao?: string | null
          baixa_por?: string | null
          baixa_valor_venda?: number | null
          chave_acesso?: string | null
          criado_em?: string
          criado_por?: string | null
          data_compra?: string | null
          descricao: string
          empresa_id?: string
          estado?: string
          fabricante?: string | null
          fornecedor_id?: string | null
          fornecedor_nome?: string | null
          fotos?: NonNullable<Json>
          garantia_ate?: string | null
          id?: string
          local_id: string
          lote_id?: string | null
          numero_nf?: string | null
          observacao?: string | null
          setor_id?: string | null
          situacao?: string
          tag: string
          tipo: string
          valor_unitario?: number | null
          vida_util_anos?: number
        }
        Update: {
          anexo_caminho?: string | null
          anexo_nome?: string | null
          baixa_data?: string | null
          baixa_destino?: string | null
          baixa_em?: string | null
          baixa_motivo?: string | null
          baixa_observacao?: string | null
          baixa_por?: string | null
          baixa_valor_venda?: number | null
          chave_acesso?: string | null
          criado_em?: string
          criado_por?: string | null
          data_compra?: string | null
          descricao?: string
          empresa_id?: string
          estado?: string
          fabricante?: string | null
          fornecedor_id?: string | null
          fornecedor_nome?: string | null
          fotos?: NonNullable<Json>
          garantia_ate?: string | null
          id?: string
          local_id?: string
          lote_id?: string | null
          numero_nf?: string | null
          observacao?: string | null
          setor_id?: string | null
          situacao?: string
          tag?: string
          tipo?: string
          valor_unitario?: number | null
          vida_util_anos?: number
        }
        Relationships: [
          {
            foreignKeyName: "imobilizados_baixa_por_fkey"
            columns: ["baixa_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizados_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizados_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizados_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizados_local_id_fkey"
            columns: ["local_id"]
            isOneToOne: false
            referencedRelation: "locais"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobilizados_setor_id_fkey"
            columns: ["setor_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      inventario_itens: {
        Row: {
          ativo_id: string
          conferido_em: string | null
          conferido_por: string | null
          empresa_id: string
          id: string
          inventario_id: string
          local_encontrado: string | null
          local_esperado: string | null
          observacao: string | null
          situacao: string
          via_qr: boolean
        }
        ComputedFields: never
        Insert: {
          ativo_id: string
          conferido_em?: string | null
          conferido_por?: string | null
          empresa_id?: string
          id?: string
          inventario_id: string
          local_encontrado?: string | null
          local_esperado?: string | null
          observacao?: string | null
          situacao?: string
          via_qr?: boolean
        }
        Update: {
          ativo_id?: string
          conferido_em?: string | null
          conferido_por?: string | null
          empresa_id?: string
          id?: string
          inventario_id?: string
          local_encontrado?: string | null
          local_esperado?: string | null
          observacao?: string | null
          situacao?: string
          via_qr?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "inventario_itens_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_conferido_por_fkey"
            columns: ["conferido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventario_itens_inventario_id_fkey"
            columns: ["inventario_id"]
            isOneToOne: false
            referencedRelation: "inventarios_fisicos"
            referencedColumns: ["id"]
          },
        ]
      }
      inventarios_fisicos: {
        Row: {
          criado_em: string
          criado_por: string | null
          empresa_id: string
          fechado_em: string | null
          fechado_por: string | null
          id: string
          local: string
          observacoes: string | null
          resumo: Json | null
          status: string
          titulo: string
          unidade_id: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          fechado_em?: string | null
          fechado_por?: string | null
          id?: string
          local?: string
          observacoes?: string | null
          resumo?: Json | null
          status?: string
          titulo: string
          unidade_id?: string | null
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          fechado_em?: string | null
          fechado_por?: string | null
          id?: string
          local?: string
          observacoes?: string | null
          resumo?: Json | null
          status?: string
          titulo?: string
          unidade_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventarios_fisicos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventarios_fisicos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventarios_fisicos_fechado_por_fkey"
            columns: ["fechado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventarios_fisicos_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      lembretes: {
        Row: {
          ativo_id: string | null
          chamado_id: string | null
          colaborador_id: string | null
          concluido_em: string | null
          concluido_por: string | null
          contrato_id: string | null
          criado_em: string
          criado_por: string | null
          descricao: string | null
          empresa_id: string
          id: string
          item_id: string | null
          licenca_id: string | null
          linha_id: string | null
          observacao_conclusao: string | null
          status: string
          titulo: string
          vence_em: string
        }
        ComputedFields: never
        Insert: {
          ativo_id?: string | null
          chamado_id?: string | null
          colaborador_id?: string | null
          concluido_em?: string | null
          concluido_por?: string | null
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          empresa_id?: string
          id?: string
          item_id?: string | null
          licenca_id?: string | null
          linha_id?: string | null
          observacao_conclusao?: string | null
          status?: string
          titulo: string
          vence_em: string
        }
        Update: {
          ativo_id?: string | null
          chamado_id?: string | null
          colaborador_id?: string | null
          concluido_em?: string | null
          concluido_por?: string | null
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          empresa_id?: string
          id?: string
          item_id?: string | null
          licenca_id?: string | null
          linha_id?: string | null
          observacao_conclusao?: string | null
          status?: string
          titulo?: string
          vence_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "lembretes_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_concluido_por_fkey"
            columns: ["concluido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "processo_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_linha_id_fkey"
            columns: ["linha_id"]
            isOneToOne: false
            referencedRelation: "linhas_telefonicas"
            referencedColumns: ["id"]
          },
        ]
      }
      licenca_atribuicoes: {
        Row: {
          atribuido_por: string | null
          colaborador_id: string
          empresa_id: string
          fim: string | null
          id: string
          inicio: string | null
          licenca_id: string
          motivo_remocao: string | null
          removido_por: string | null
        }
        ComputedFields: never
        Insert: {
          atribuido_por?: string | null
          colaborador_id: string
          empresa_id?: string
          fim?: string | null
          id?: string
          inicio?: string | null
          licenca_id: string
          motivo_remocao?: string | null
          removido_por?: string | null
        }
        Update: {
          atribuido_por?: string | null
          colaborador_id?: string
          empresa_id?: string
          fim?: string | null
          id?: string
          inicio?: string | null
          licenca_id?: string
          motivo_remocao?: string | null
          removido_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "licenca_atribuicoes_atribuido_por_fkey"
            columns: ["atribuido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licenca_atribuicoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licenca_atribuicoes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licenca_atribuicoes_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licenca_atribuicoes_removido_por_fkey"
            columns: ["removido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      licenca_eventos: {
        Row: {
          em: string
          empresa_id: string
          id: string
          licenca_id: string
          motivo: string
          por: string | null
          tipo: string
          total_antes: number | null
          total_depois: number | null
          valor_antes: number | null
          valor_depois: number | null
        }
        ComputedFields: never
        Insert: {
          em?: string
          empresa_id?: string
          id?: string
          licenca_id: string
          motivo: string
          por?: string | null
          tipo: string
          total_antes?: number | null
          total_depois?: number | null
          valor_antes?: number | null
          valor_depois?: number | null
        }
        Update: {
          em?: string
          empresa_id?: string
          id?: string
          licenca_id?: string
          motivo?: string
          por?: string | null
          tipo?: string
          total_antes?: number | null
          total_depois?: number | null
          valor_antes?: number | null
          valor_depois?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "licenca_eventos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licenca_eventos_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licenca_eventos_por_fkey"
            columns: ["por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      licencas_segredos: {
        Row: {
          chave_contrato: string | null
          empresa_id: string
          licenca_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chave_contrato?: string | null
          empresa_id?: string
          licenca_id: string
          updated_at?: string
        }
        Update: {
          chave_contrato?: string | null
          empresa_id?: string
          licenca_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "licencas_segredos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_segredos_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: true
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
        ]
      }
      licencas_software: {
        Row: {
          anexo_caminho: string | null
          anexo_nome: string | null
          assentos_totais: number
          aviso_cancelamento_dias: number | null
          cartao_final: string | null
          categoria_despesa: string
          centro_custo: string | null
          colaboradores_ids: Json | null
          comprado_direto: boolean
          created_at: string
          data_renovacao: string | null
          departamento_id: string | null
          dia_vencimento: number
          empresa_id: string
          fabricante: string | null
          forma_cobranca: string
          forma_pagamento: string | null
          fornecedor: string
          fornecedor_id: string | null
          id: string
          inativacao_motivo: string | null
          inativada_em: string | null
          inativada_por: string | null
          moeda: string
          nome: string
          observacoes: string | null
          pagamento_titular: string | null
          preco_por_assento: boolean
          renovacao_automatica: boolean
          responsavel_id: string | null
          status: string
          tipo_cobranca: string | null
          tipo_licenciamento: string
          url_painel: string | null
          valor_assento: number | null
          valor_mensal: number
          valor_moeda: number | null
        }
        ComputedFields: never
        Insert: {
          anexo_caminho?: string | null
          anexo_nome?: string | null
          assentos_totais?: number
          aviso_cancelamento_dias?: number | null
          cartao_final?: string | null
          categoria_despesa?: string
          centro_custo?: string | null
          colaboradores_ids?: Json | null
          comprado_direto?: boolean
          created_at?: string
          data_renovacao?: string | null
          departamento_id?: string | null
          dia_vencimento?: number
          empresa_id?: string
          fabricante?: string | null
          forma_cobranca?: string
          forma_pagamento?: string | null
          fornecedor: string
          fornecedor_id?: string | null
          id: string
          inativacao_motivo?: string | null
          inativada_em?: string | null
          inativada_por?: string | null
          moeda?: string
          nome: string
          observacoes?: string | null
          pagamento_titular?: string | null
          preco_por_assento?: boolean
          renovacao_automatica?: boolean
          responsavel_id?: string | null
          status?: string
          tipo_cobranca?: string | null
          tipo_licenciamento?: string
          url_painel?: string | null
          valor_assento?: number | null
          valor_mensal?: number
          valor_moeda?: number | null
        }
        Update: {
          anexo_caminho?: string | null
          anexo_nome?: string | null
          assentos_totais?: number
          aviso_cancelamento_dias?: number | null
          cartao_final?: string | null
          categoria_despesa?: string
          centro_custo?: string | null
          colaboradores_ids?: Json | null
          comprado_direto?: boolean
          created_at?: string
          data_renovacao?: string | null
          departamento_id?: string | null
          dia_vencimento?: number
          empresa_id?: string
          fabricante?: string | null
          forma_cobranca?: string
          forma_pagamento?: string | null
          fornecedor?: string
          fornecedor_id?: string | null
          id?: string
          inativacao_motivo?: string | null
          inativada_em?: string | null
          inativada_por?: string | null
          moeda?: string
          nome?: string
          observacoes?: string | null
          pagamento_titular?: string | null
          preco_por_assento?: boolean
          renovacao_automatica?: boolean
          responsavel_id?: string | null
          status?: string
          tipo_cobranca?: string | null
          tipo_licenciamento?: string
          url_painel?: string | null
          valor_assento?: number | null
          valor_mensal?: number
          valor_moeda?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "licencas_software_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_software_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_software_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_software_inativada_por_fkey"
            columns: ["inativada_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "licencas_software_responsavel_id_fkey"
            columns: ["responsavel_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      linha_atribuicoes: {
        Row: {
          atribuido_por: string | null
          colaborador_id: string
          empresa_id: string
          fim: string | null
          id: string
          inicio: string | null
          linha_id: string
          removido_por: string | null
        }
        ComputedFields: never
        Insert: {
          atribuido_por?: string | null
          colaborador_id: string
          empresa_id?: string
          fim?: string | null
          id?: string
          inicio?: string | null
          linha_id: string
          removido_por?: string | null
        }
        Update: {
          atribuido_por?: string | null
          colaborador_id?: string
          empresa_id?: string
          fim?: string | null
          id?: string
          inicio?: string | null
          linha_id?: string
          removido_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "linha_atribuicoes_atribuido_por_fkey"
            columns: ["atribuido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linha_atribuicoes_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linha_atribuicoes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linha_atribuicoes_linha_id_fkey"
            columns: ["linha_id"]
            isOneToOne: false
            referencedRelation: "linhas_telefonicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linha_atribuicoes_removido_por_fkey"
            columns: ["removido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      linhas_telefonicas: {
        Row: {
          ativo_id: string | null
          centro_custo: string | null
          chip: string | null
          colaborador_id: string | null
          contrato_id: string | null
          criado_em: string
          criado_por: string | null
          departamento_id: string | null
          dia_vencimento: number
          empresa_id: string
          franquia: string | null
          id: string
          numero: string
          observacoes: string | null
          plano: string | null
          status: string
          tipo: string
          valor_mensal: number | null
        }
        ComputedFields: never
        Insert: {
          ativo_id?: string | null
          centro_custo?: string | null
          chip?: string | null
          colaborador_id?: string | null
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          dia_vencimento?: number
          empresa_id?: string
          franquia?: string | null
          id?: string
          numero: string
          observacoes?: string | null
          plano?: string | null
          status?: string
          tipo?: string
          valor_mensal?: number | null
        }
        Update: {
          ativo_id?: string | null
          centro_custo?: string | null
          chip?: string | null
          colaborador_id?: string | null
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          dia_vencimento?: number
          empresa_id?: string
          franquia?: string | null
          id?: string
          numero?: string
          observacoes?: string | null
          plano?: string | null
          status?: string
          tipo?: string
          valor_mensal?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "linhas_telefonicas_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linhas_telefonicas_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linhas_telefonicas_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linhas_telefonicas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linhas_telefonicas_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "linhas_telefonicas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      locais: {
        Row: {
          ativo: boolean
          criado_em: string
          criado_por: string | null
          empresa_id: string
          id: string
          nome: string
          unidade_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          id?: string
          nome: string
          unidade_id?: string | null
        }
        Update: {
          ativo?: boolean
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          id?: string
          nome?: string
          unidade_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locais_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locais_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "locais_unidade_id_fkey"
            columns: ["unidade_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      manutencoes: {
        Row: {
          aberta_em: string
          ativo_id: string
          chamado_id: string | null
          coberto_garantia: boolean
          concluida_em: string | null
          contrato_id: string | null
          criado_em: string
          criado_por: string | null
          custo: number
          descricao: string
          empresa_id: string
          encerrado_em: string | null
          encerrado_por: string | null
          fornecedor_id: string | null
          id: string
          numero_os: string | null
          observacoes: string | null
          previsao: string | null
          status: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          aberta_em?: string
          ativo_id: string
          chamado_id?: string | null
          coberto_garantia?: boolean
          concluida_em?: string | null
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          custo?: number
          descricao: string
          empresa_id?: string
          encerrado_em?: string | null
          encerrado_por?: string | null
          fornecedor_id?: string | null
          id?: string
          numero_os?: string | null
          observacoes?: string | null
          previsao?: string | null
          status?: string
          tipo: string
        }
        Update: {
          aberta_em?: string
          ativo_id?: string
          chamado_id?: string | null
          coberto_garantia?: boolean
          concluida_em?: string | null
          contrato_id?: string | null
          criado_em?: string
          criado_por?: string | null
          custo?: number
          descricao?: string
          empresa_id?: string
          encerrado_em?: string | null
          encerrado_por?: string | null
          fornecedor_id?: string | null
          id?: string
          numero_os?: string | null
          observacoes?: string | null
          previsao?: string | null
          status?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "manutencoes_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_contrato_id_fkey"
            columns: ["contrato_id"]
            isOneToOne: false
            referencedRelation: "contratos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_encerrado_por_fkey"
            columns: ["encerrado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      materiais_apoio: {
        Row: {
          arquivado_em: string | null
          audiencia: string
          atualizado_em: string
          autor_id: string
          categoria: string
          conteudo: NonNullable<Json>
          criado_em: string
          empresa_id: string
          id: string
          publicado: boolean
          titulo: string
        }
        ComputedFields: never
        Insert: {
          arquivado_em?: string | null
          atualizado_em?: string
          audiencia?: string
          autor_id?: string
          categoria?: string
          conteudo?: NonNullable<Json>
          criado_em?: string
          empresa_id: string
          id?: string
          publicado?: boolean
          titulo: string
        }
        Update: {
          arquivado_em?: string | null
          atualizado_em?: string
          audiencia?: string
          autor_id?: string
          categoria?: string
          conteudo?: NonNullable<Json>
          criado_em?: string
          empresa_id?: string
          id?: string
          publicado?: boolean
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "materiais_apoio_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      materiais_vinculos: {
        Row: {
          alvo_id: string | null
          empresa_id: string
          exibicao: string
          id: string
          material_id: string
          rotulo: string | null
          tipo: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          alvo_id?: string | null
          empresa_id: string
          exibicao?: string
          id?: string
          material_id: string
          rotulo?: string | null
          tipo: string
          url?: string | null
        }
        Update: {
          alvo_id?: string | null
          empresa_id?: string
          exibicao?: string
          id?: string
          material_id?: string
          rotulo?: string | null
          tipo?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materiais_vinculos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materiais_vinculos_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materiais_apoio"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_alertas: {
        Row: {
          aberto_em: string
          atualizado_em: string
          chamado_id: string | null
          detalhe: string | null
          dispositivo_id: string | null
          empresa_id: string
          fechado_em: string | null
          fechado_manual: boolean
          fechado_por: string | null
          gravidade: string
          id: string
          local_id: string | null
          ocorrencias: number
          status: string
          tipo: string
          titulo: string
          ultima_ocorrencia_em: string | null
        }
        ComputedFields: never
        Insert: {
          aberto_em?: string
          atualizado_em?: string
          chamado_id?: string | null
          detalhe?: string | null
          dispositivo_id?: string | null
          empresa_id?: string
          fechado_em?: string | null
          fechado_manual?: boolean
          fechado_por?: string | null
          gravidade: string
          id?: string
          local_id?: string | null
          ocorrencias?: number
          status?: string
          tipo: string
          titulo: string
          ultima_ocorrencia_em?: string | null
        }
        Update: {
          aberto_em?: string
          atualizado_em?: string
          chamado_id?: string | null
          detalhe?: string | null
          dispositivo_id?: string | null
          empresa_id?: string
          fechado_em?: string | null
          fechado_manual?: boolean
          fechado_por?: string | null
          gravidade?: string
          id?: string
          local_id?: string | null
          ocorrencias?: number
          status?: string
          tipo?: string
          titulo?: string
          ultima_ocorrencia_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monitor_alertas_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_alertas_dispositivo_id_fkey"
            columns: ["dispositivo_id"]
            isOneToOne: false
            referencedRelation: "monitor_dispositivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_alertas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_alertas_fechado_por_fkey"
            columns: ["fechado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_alertas_local_id_fkey"
            columns: ["local_id"]
            isOneToOne: false
            referencedRelation: "locais"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_config: {
        Row: {
          agente_link: string | null
          atualizado_em: string
          bateria_min_pct: number
          chave_gerada_em: string | null
          chave_hash: string | null
          chave_prefixo: string | null
          critico_abre_chamado: boolean
          disco_abre_pct: number
          disco_fecha_pct: number
          empresa_id: string
          expediente_dias: number[]
          expediente_fim: number
          expediente_inicio: number
          fuso: string
          instavel_janela_min: number
          instavel_quedas: number
          leituras_seguidas: number
          mem_abre_pct: number
          mem_fecha_pct: number
          mem_leituras_seguidas: number
          mesh_url: string | null
          queda_espera_min: number
          queda_janela_min: number
          queda_pct: number
          sem_contato_dias: number
          tol_expediente_min: number
          tol_sempre_min: number
          ultimo_recebimento: string | null
          windows_dias: number
        }
        ComputedFields: never
        Insert: {
          agente_link?: string | null
          atualizado_em?: string
          bateria_min_pct?: number
          chave_gerada_em?: string | null
          chave_hash?: string | null
          chave_prefixo?: string | null
          critico_abre_chamado?: boolean
          disco_abre_pct?: number
          disco_fecha_pct?: number
          empresa_id?: string
          expediente_dias?: number[]
          expediente_fim?: number
          expediente_inicio?: number
          fuso?: string
          instavel_janela_min?: number
          instavel_quedas?: number
          leituras_seguidas?: number
          mem_abre_pct?: number
          mem_fecha_pct?: number
          mem_leituras_seguidas?: number
          mesh_url?: string | null
          queda_espera_min?: number
          queda_janela_min?: number
          queda_pct?: number
          sem_contato_dias?: number
          tol_expediente_min?: number
          tol_sempre_min?: number
          ultimo_recebimento?: string | null
          windows_dias?: number
        }
        Update: {
          agente_link?: string | null
          atualizado_em?: string
          bateria_min_pct?: number
          chave_gerada_em?: string | null
          chave_hash?: string | null
          chave_prefixo?: string | null
          critico_abre_chamado?: boolean
          disco_abre_pct?: number
          disco_fecha_pct?: number
          empresa_id?: string
          expediente_dias?: number[]
          expediente_fim?: number
          expediente_inicio?: number
          fuso?: string
          instavel_janela_min?: number
          instavel_quedas?: number
          leituras_seguidas?: number
          mem_abre_pct?: number
          mem_fecha_pct?: number
          mem_leituras_seguidas?: number
          mesh_url?: string | null
          queda_espera_min?: number
          queda_janela_min?: number
          queda_pct?: number
          sem_contato_dias?: number
          tol_expediente_min?: number
          tol_sempre_min?: number
          ultimo_recebimento?: string | null
          windows_dias?: number
        }
        Relationships: [
          {
            foreignKeyName: "monitor_config_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: true
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_dispositivos: {
        Row: {
          ampliado_em: string | null
          antivirus_ok: boolean | null
          ativo_id: string | null
          atualizacoes: Json | null
          atualizacoes_pendentes: number | null
          atualizado_em: string
          av_desligado: number
          bat_baixa: number
          bateria: boolean | null
          bateria_carga_pct: number | null
          bateria_info: Json | null
          bateria_saude_pct: number | null
          bitlocker_estado: string | null
          bl_desligado: number
          cpu: string | null
          cpu_pct: number | null
          criado_em: string
          disco_altas: number
          disco_gb: number | null
          disco_pct: number | null
          empresa_id: string
          fabricante: string | null
          grupo: string | null
          hardware: Json | null
          hostname: string | null
          id: string
          ip: string | null
          ligado_desde: string | null
          mac: string | null
          modelo: string | null
          node_id: string
          nome: string
          offline_desde: string | null
          online: boolean | null
          ram_altas: number
          ram_gb: number | null
          ram_pct: number | null
          seguranca: Json | null
          serie: string | null
          so: string | null
          substituido_em: string | null
          substituido_por: string | null
          tipo_equipamento: string | null
          ultima_atualizacao_windows: string | null
          ultimo_contato: string | null
          ultimo_evento: string | null
          uso_lido_em: string | null
          usuario_atual: string | null
          usuarios: Json | null
          vigilancia: string | null
          vinculo_manual: boolean
        }
        ComputedFields: never
        Insert: {
          ampliado_em?: string | null
          antivirus_ok?: boolean | null
          ativo_id?: string | null
          atualizacoes?: Json | null
          atualizacoes_pendentes?: number | null
          atualizado_em?: string
          av_desligado?: number
          bat_baixa?: number
          bateria?: boolean | null
          bateria_carga_pct?: number | null
          bateria_info?: Json | null
          bateria_saude_pct?: number | null
          bitlocker_estado?: string | null
          bl_desligado?: number
          cpu?: string | null
          cpu_pct?: number | null
          criado_em?: string
          disco_altas?: number
          disco_gb?: number | null
          disco_pct?: number | null
          empresa_id?: string
          fabricante?: string | null
          grupo?: string | null
          hardware?: Json | null
          hostname?: string | null
          id?: string
          ip?: string | null
          ligado_desde?: string | null
          mac?: string | null
          modelo?: string | null
          node_id: string
          nome?: string
          offline_desde?: string | null
          online?: boolean | null
          ram_altas?: number
          ram_gb?: number | null
          ram_pct?: number | null
          seguranca?: Json | null
          serie?: string | null
          so?: string | null
          substituido_em?: string | null
          substituido_por?: string | null
          tipo_equipamento?: string | null
          ultima_atualizacao_windows?: string | null
          ultimo_contato?: string | null
          ultimo_evento?: string | null
          uso_lido_em?: string | null
          usuario_atual?: string | null
          usuarios?: Json | null
          vigilancia?: string | null
          vinculo_manual?: boolean
        }
        Update: {
          ampliado_em?: string | null
          antivirus_ok?: boolean | null
          ativo_id?: string | null
          atualizacoes?: Json | null
          atualizacoes_pendentes?: number | null
          atualizado_em?: string
          av_desligado?: number
          bat_baixa?: number
          bateria?: boolean | null
          bateria_carga_pct?: number | null
          bateria_info?: Json | null
          bateria_saude_pct?: number | null
          bitlocker_estado?: string | null
          bl_desligado?: number
          cpu?: string | null
          cpu_pct?: number | null
          criado_em?: string
          disco_altas?: number
          disco_gb?: number | null
          disco_pct?: number | null
          empresa_id?: string
          fabricante?: string | null
          grupo?: string | null
          hardware?: Json | null
          hostname?: string | null
          id?: string
          ip?: string | null
          ligado_desde?: string | null
          mac?: string | null
          modelo?: string | null
          node_id?: string
          nome?: string
          offline_desde?: string | null
          online?: boolean | null
          ram_altas?: number
          ram_gb?: number | null
          ram_pct?: number | null
          seguranca?: Json | null
          serie?: string | null
          so?: string | null
          substituido_em?: string | null
          substituido_por?: string | null
          tipo_equipamento?: string | null
          ultima_atualizacao_windows?: string | null
          ultimo_contato?: string | null
          ultimo_evento?: string | null
          uso_lido_em?: string | null
          usuario_atual?: string | null
          usuarios?: Json | null
          vigilancia?: string | null
          vinculo_manual?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "monitor_dispositivos_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_dispositivos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_dispositivos_substituido_por_fkey"
            columns: ["substituido_por"]
            isOneToOne: false
            referencedRelation: "monitor_dispositivos"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_eventos: {
        Row: {
          detalhe: string | null
          dispositivo_id: string | null
          em: string
          empresa_id: string
          id: string
          ignorado: boolean
          local_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          detalhe?: string | null
          dispositivo_id?: string | null
          em?: string
          empresa_id?: string
          id?: string
          ignorado?: boolean
          local_id?: string | null
          tipo: string
        }
        Update: {
          detalhe?: string | null
          dispositivo_id?: string | null
          em?: string
          empresa_id?: string
          id?: string
          ignorado?: boolean
          local_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "monitor_eventos_dispositivo_id_fkey"
            columns: ["dispositivo_id"]
            isOneToOne: false
            referencedRelation: "monitor_dispositivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_eventos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_eventos_local_id_fkey"
            columns: ["local_id"]
            isOneToOne: false
            referencedRelation: "locais"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_programas: {
        Row: {
          dispositivo_id: string
          editor: string | null
          empresa_id: string
          id: string
          instalado_em: string | null
          nome: string
          versao: string | null
        }
        ComputedFields: never
        Insert: {
          dispositivo_id: string
          editor?: string | null
          empresa_id?: string
          id?: string
          instalado_em?: string | null
          nome: string
          versao?: string | null
        }
        Update: {
          dispositivo_id?: string
          editor?: string | null
          empresa_id?: string
          id?: string
          instalado_em?: string | null
          nome?: string
          versao?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monitor_programas_dispositivo_id_fkey"
            columns: ["dispositivo_id"]
            isOneToOne: false
            referencedRelation: "monitor_dispositivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_programas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_silencios: {
        Row: {
          ate: string
          criado_em: string
          criado_por: string | null
          dispositivo_id: string | null
          empresa_id: string
          id: string
          local_id: string | null
          motivo: string | null
        }
        ComputedFields: never
        Insert: {
          ate: string
          criado_em?: string
          criado_por?: string | null
          dispositivo_id?: string | null
          empresa_id?: string
          id?: string
          local_id?: string | null
          motivo?: string | null
        }
        Update: {
          ate?: string
          criado_em?: string
          criado_por?: string | null
          dispositivo_id?: string | null
          empresa_id?: string
          id?: string
          local_id?: string | null
          motivo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monitor_silencios_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_silencios_dispositivo_id_fkey"
            columns: ["dispositivo_id"]
            isOneToOne: false
            referencedRelation: "monitor_dispositivos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_silencios_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitor_silencios_local_id_fkey"
            columns: ["local_id"]
            isOneToOne: false
            referencedRelation: "locais"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamentos: {
        Row: {
          ano: number
          area: string
          atualizado_em: string
          categoria: string
          criado_em: string
          criado_por: string | null
          departamento_id: string | null
          empresa_id: string
          id: string
          meses: NonNullable<Json>
          natureza: string | null
          observacoes: string | null
          origem: string
          valor_anual: number
        }
        ComputedFields: never
        Insert: {
          ano: number
          area?: string
          atualizado_em?: string
          categoria: string
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          empresa_id?: string
          id?: string
          meses?: NonNullable<Json>
          natureza?: string | null
          observacoes?: string | null
          origem?: string
          valor_anual?: number
        }
        Update: {
          ano?: number
          area?: string
          atualizado_em?: string
          categoria?: string
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          empresa_id?: string
          id?: string
          meses?: NonNullable<Json>
          natureza?: string | null
          observacoes?: string | null
          origem?: string
          valor_anual?: number
        }
        Relationships: [
          {
            foreignKeyName: "orcamentos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      pagamentos_conta: {
        Row: {
          conta_id: string
          criado_em: string
          forma: string
          id: number
          observacao: string | null
          origem: string
          periodo_ate: string
          periodo_de: string
          referencia_externa: string | null
          registrado_por: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          conta_id: string
          criado_em?: string
          forma: string
          id?: number
          observacao?: string | null
          origem?: string
          periodo_ate: string
          periodo_de: string
          referencia_externa?: string | null
          registrado_por?: string | null
          valor: number
        }
        Update: {
          conta_id?: string
          criado_em?: string
          forma?: string
          id?: number
          observacao?: string | null
          origem?: string
          periodo_ate?: string
          periodo_de?: string
          referencia_externa?: string | null
          registrado_por?: string | null
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_conta_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_cotacoes: {
        Row: {
          arquivo_caminho: string | null
          criado_em: string
          criado_por: string | null
          descricao: string | null
          empresa_id: string
          fornecedor_id: string | null
          id: string
          imagem_url: string | null
          item_id: string | null
          link: string | null
          loja: string | null
          marca: string | null
          modelo: string | null
          observacoes: string | null
          pedido_id: string
          prazo_dias: number | null
          validade: string | null
          valor: number
          vencedora: boolean
        }
        ComputedFields: never
        Insert: {
          arquivo_caminho?: string | null
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          empresa_id?: string
          fornecedor_id?: string | null
          id?: string
          imagem_url?: string | null
          item_id?: string | null
          link?: string | null
          loja?: string | null
          marca?: string | null
          modelo?: string | null
          observacoes?: string | null
          pedido_id: string
          prazo_dias?: number | null
          validade?: string | null
          valor: number
          vencedora?: boolean
        }
        Update: {
          arquivo_caminho?: string | null
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          empresa_id?: string
          fornecedor_id?: string | null
          id?: string
          imagem_url?: string | null
          item_id?: string | null
          link?: string | null
          loja?: string | null
          marca?: string | null
          modelo?: string | null
          observacoes?: string | null
          pedido_id?: string
          prazo_dias?: number | null
          validade?: string | null
          valor?: number
          vencedora?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "pedido_cotacoes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_cotacoes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_cotacoes_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_cotacoes_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "pedido_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_cotacoes_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_eventos: {
        Row: {
          campo: string | null
          de: string | null
          em: string
          empresa_id: string
          id: string
          motivo: string | null
          para: string
          pedido_id: string
          por: string | null
        }
        ComputedFields: never
        Insert: {
          campo?: string | null
          de?: string | null
          em?: string
          empresa_id?: string
          id?: string
          motivo?: string | null
          para: string
          pedido_id: string
          por?: string | null
        }
        Update: {
          campo?: string | null
          de?: string | null
          em?: string
          empresa_id?: string
          id?: string
          motivo?: string | null
          para?: string
          pedido_id?: string
          por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_eventos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_eventos_por_fkey"
            columns: ["por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_itens: {
        Row: {
          categoria_ativo: string | null
          descricao: string
          divergencia: string | null
          empresa_id: string
          especificacao: string | null
          estoque_item_id: string | null
          id: string
          imagem_url: string | null
          licenca_id: string | null
          link: string | null
          marca: string | null
          modelo: string | null
          natureza: string | null
          natureza_manual: boolean
          natureza_motivo: string | null
          ordem: number
          pedido_id: string
          quantidade: number
          quantidade_recebida: number
          tipo: string
          valor_referencia: number | null
          valor_unitario: number | null
        }
        ComputedFields: never
        Insert: {
          categoria_ativo?: string | null
          descricao: string
          divergencia?: string | null
          empresa_id?: string
          especificacao?: string | null
          estoque_item_id?: string | null
          id?: string
          imagem_url?: string | null
          licenca_id?: string | null
          link?: string | null
          marca?: string | null
          modelo?: string | null
          natureza?: string | null
          natureza_manual?: boolean
          natureza_motivo?: string | null
          ordem?: number
          pedido_id: string
          quantidade?: number
          quantidade_recebida?: number
          tipo: string
          valor_referencia?: number | null
          valor_unitario?: number | null
        }
        Update: {
          categoria_ativo?: string | null
          descricao?: string
          divergencia?: string | null
          empresa_id?: string
          especificacao?: string | null
          estoque_item_id?: string | null
          id?: string
          imagem_url?: string | null
          licenca_id?: string | null
          link?: string | null
          marca?: string | null
          modelo?: string | null
          natureza?: string | null
          natureza_manual?: boolean
          natureza_motivo?: string | null
          ordem?: number
          pedido_id?: string
          quantidade?: number
          quantidade_recebida?: number
          tipo?: string
          valor_referencia?: number | null
          valor_unitario?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_itens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_estoque_item_id_fkey"
            columns: ["estoque_item_id"]
            isOneToOne: false
            referencedRelation: "estoque_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_mensagens: {
        Row: {
          anexo_caminho: string | null
          autor_id: string | null
          criado_em: string
          empresa_id: string
          id: string
          interna: boolean
          pedido_id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          anexo_caminho?: string | null
          autor_id?: string | null
          criado_em?: string
          empresa_id?: string
          id?: string
          interna?: boolean
          pedido_id: string
          texto: string
        }
        Update: {
          anexo_caminho?: string | null
          autor_id?: string | null
          criado_em?: string
          empresa_id?: string
          id?: string
          interna?: boolean
          pedido_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedido_mensagens_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_mensagens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedido_mensagens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_assinatura: {
        Row: {
          atendido_em: string | null
          atendido_por: string | null
          conta_id: string
          criado_em: string
          id: number
          observacao: string | null
          pedido_por: string | null
          plano: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          atendido_em?: string | null
          atendido_por?: string | null
          conta_id: string
          criado_em?: string
          id?: number
          observacao?: string | null
          pedido_por?: string | null
          plano?: string | null
          tipo: string
        }
        Update: {
          atendido_em?: string | null
          atendido_por?: string | null
          conta_id?: string
          criado_em?: string
          id?: number
          observacao?: string | null
          pedido_por?: string | null
          plano?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_assinatura_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_assinatura_plano_fkey"
            columns: ["plano"]
            isOneToOne: false
            referencedRelation: "planos"
            referencedColumns: ["id"]
          },
        ]
      }
      pedidos_compra: {
        Row: {
          aprovacao_forma: string | null
          aprovacao_obs: string | null
          aprovado_em: string | null
          aprovado_gestor_em: string | null
          aprovado_gestor_por: string | null
          aprovado_por: string | null
          aprovador_id: string | null
          aprovador_nome: string | null
          area: string
          atualizado_em: string
          categoria: string
          chamado_id: string | null
          codigo: string | null
          colaborador_destino_id: string | null
          compra_desconto: number | null
          compra_frete: number | null
          compra_parcelas: number | null
          cotacao_reaberta: boolean
          criado_em: string
          criado_por: string | null
          data_compra: string | null
          departamento_id: string | null
          empresa_id: string
          fatura_id: string | null
          forma_pagamento: string | null
          fornecedor_id: string | null
          fornecedor_troca_motivo: string | null
          gestor_id: string | null
          id: string
          justificativa: string | null
          link_compra: string | null
          loja_compra: string | null
          motivo: string | null
          necessario_em: string | null
          nf_arquivo: string | null
          nf_chave: string | null
          numero_nf: string | null
          processo_item_id: string | null
          recebido_em: string | null
          recebido_por: string | null
          recebimento_anexo: string | null
          recebimento_obs: string | null
          solicitante_id: string | null
          status: string
          tipo_pedido: string
          titulo: string
          valor_final: number | null
          vencimento: string | null
        }
        ComputedFields: never
        Insert: {
          aprovacao_forma?: string | null
          aprovacao_obs?: string | null
          aprovado_em?: string | null
          aprovado_gestor_em?: string | null
          aprovado_gestor_por?: string | null
          aprovado_por?: string | null
          aprovador_id?: string | null
          aprovador_nome?: string | null
          area?: string
          atualizado_em?: string
          categoria?: string
          chamado_id?: string | null
          codigo?: string | null
          colaborador_destino_id?: string | null
          compra_desconto?: number | null
          compra_frete?: number | null
          compra_parcelas?: number | null
          cotacao_reaberta?: boolean
          criado_em?: string
          criado_por?: string | null
          data_compra?: string | null
          departamento_id?: string | null
          empresa_id?: string
          fatura_id?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          fornecedor_troca_motivo?: string | null
          gestor_id?: string | null
          id?: string
          justificativa?: string | null
          link_compra?: string | null
          loja_compra?: string | null
          motivo?: string | null
          necessario_em?: string | null
          nf_arquivo?: string | null
          nf_chave?: string | null
          numero_nf?: string | null
          processo_item_id?: string | null
          recebido_em?: string | null
          recebido_por?: string | null
          recebimento_anexo?: string | null
          recebimento_obs?: string | null
          solicitante_id?: string | null
          status?: string
          tipo_pedido?: string
          titulo: string
          valor_final?: number | null
          vencimento?: string | null
        }
        Update: {
          aprovacao_forma?: string | null
          aprovacao_obs?: string | null
          aprovado_em?: string | null
          aprovado_gestor_em?: string | null
          aprovado_gestor_por?: string | null
          aprovado_por?: string | null
          aprovador_id?: string | null
          aprovador_nome?: string | null
          area?: string
          atualizado_em?: string
          categoria?: string
          chamado_id?: string | null
          codigo?: string | null
          colaborador_destino_id?: string | null
          compra_desconto?: number | null
          compra_frete?: number | null
          compra_parcelas?: number | null
          cotacao_reaberta?: boolean
          criado_em?: string
          criado_por?: string | null
          data_compra?: string | null
          departamento_id?: string | null
          empresa_id?: string
          fatura_id?: string | null
          forma_pagamento?: string | null
          fornecedor_id?: string | null
          fornecedor_troca_motivo?: string | null
          gestor_id?: string | null
          id?: string
          justificativa?: string | null
          link_compra?: string | null
          loja_compra?: string | null
          motivo?: string | null
          necessario_em?: string | null
          nf_arquivo?: string | null
          nf_chave?: string | null
          numero_nf?: string | null
          processo_item_id?: string | null
          recebido_em?: string | null
          recebido_por?: string | null
          recebimento_anexo?: string | null
          recebimento_obs?: string | null
          solicitante_id?: string | null
          status?: string
          tipo_pedido?: string
          titulo?: string
          valor_final?: number | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_compra_aprovado_gestor_por_fkey"
            columns: ["aprovado_gestor_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_aprovado_por_fkey"
            columns: ["aprovado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_aprovador_id_fkey"
            columns: ["aprovador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_colaborador_destino_id_fkey"
            columns: ["colaborador_destino_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_fatura_id_fkey"
            columns: ["fatura_id"]
            isOneToOne: false
            referencedRelation: "faturas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_gestor_id_fkey"
            columns: ["gestor_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_processo_item_id_fkey"
            columns: ["processo_item_id"]
            isOneToOne: false
            referencedRelation: "processo_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_recebido_por_fkey"
            columns: ["recebido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_compra_solicitante_id_fkey"
            columns: ["solicitante_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
        ]
      }
      planos: {
        Row: {
          ativo: boolean
          atualizado_em: string
          descricao: string | null
          destaque: boolean
          id: string
          inclui: string[]
          limite_ativos: number | null
          limite_empresas: number | null
          limite_usuarios: number | null
          minimo_assentos: number
          nome: string
          ordem: number
          preco_assento: number
          preco_mensal: number
          visivel_site: boolean
          volume_a_partir: number | null
          volume_desconto: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          descricao?: string | null
          destaque?: boolean
          id: string
          inclui?: string[]
          limite_ativos?: number | null
          limite_empresas?: number | null
          limite_usuarios?: number | null
          minimo_assentos?: number
          nome: string
          ordem?: number
          preco_assento?: number
          preco_mensal?: number
          visivel_site?: boolean
          volume_a_partir?: number | null
          volume_desconto?: number | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          descricao?: string | null
          destaque?: boolean
          id?: string
          inclui?: string[]
          limite_ativos?: number | null
          limite_empresas?: number | null
          limite_usuarios?: number | null
          minimo_assentos?: number
          nome?: string
          ordem?: number
          preco_assento?: number
          preco_mensal?: number
          visivel_site?: boolean
          volume_a_partir?: number | null
          volume_desconto?: number | null
        }
        Relationships: []
      }
      plataforma_admins: {
        Row: {
          auth_user_id: string
          criado_em: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          criado_em?: string
        }
        Update: {
          auth_user_id?: string
          criado_em?: string
        }
        Relationships: []
      }
      plataforma_config: {
        Row: {
          atualizado_em: string
          cnpj: string | null
          encarregado_email: string | null
          encarregado_nome: string | null
          endereco: string | null
          foro: string | null
          id: boolean
          nome_fantasia: string | null
          razao_social: string | null
          suporte_email: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          cnpj?: string | null
          encarregado_email?: string | null
          encarregado_nome?: string | null
          endereco?: string | null
          foro?: string | null
          id?: boolean
          nome_fantasia?: string | null
          razao_social?: string | null
          suporte_email?: string | null
        }
        Update: {
          atualizado_em?: string
          cnpj?: string | null
          encarregado_email?: string | null
          encarregado_nome?: string | null
          endereco?: string | null
          foro?: string | null
          id?: boolean
          nome_fantasia?: string | null
          razao_social?: string | null
          suporte_email?: string | null
        }
        Relationships: []
      }
      plataforma_eventos: {
        Row: {
          acao: string
          conta_id: string | null
          criado_em: string
          detalhe: NonNullable<Json>
          id: number
          por: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          conta_id?: string | null
          criado_em?: string
          detalhe?: NonNullable<Json>
          id?: number
          por?: string | null
        }
        Update: {
          acao?: string
          conta_id?: string | null
          criado_em?: string
          detalhe?: NonNullable<Json>
          id?: number
          por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plataforma_eventos_conta_id_fkey"
            columns: ["conta_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id"]
          },
        ]
      }
      processo_eventos: {
        Row: {
          acao: string
          chamado_id: string
          detalhe: Json | null
          em: string
          empresa_id: string
          id: number
          item_id: string | null
          por: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          chamado_id: string
          detalhe?: Json | null
          em?: string
          empresa_id?: string
          id?: never
          item_id?: string | null
          por?: string | null
        }
        Update: {
          acao?: string
          chamado_id?: string
          detalhe?: Json | null
          em?: string
          empresa_id?: string
          id?: never
          item_id?: string | null
          por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "processo_eventos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      processo_itens: {
        Row: {
          ativo_id: string | null
          ativos_extras: NonNullable<Json>
          catalogo_id: string | null
          chamado_id: string
          concluido_em: string | null
          concluido_por: string | null
          condicao: string | null
          criado_em: string
          criado_por: string | null
          destino: string | null
          destino_colaborador_id: string | null
          detalhe: string | null
          empresa_id: string
          estoque_item_id: string | null
          id: string
          identificador: string | null
          lembrete_em: string | null
          licenca_id: string | null
          linha_id: string | null
          observacao: string | null
          ordem: number
          recurso_id: string | null
          status: string
          sugerido_por: string
          tipo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          ativo_id?: string | null
          ativos_extras?: NonNullable<Json>
          catalogo_id?: string | null
          chamado_id: string
          concluido_em?: string | null
          concluido_por?: string | null
          condicao?: string | null
          criado_em?: string
          criado_por?: string | null
          destino?: string | null
          destino_colaborador_id?: string | null
          detalhe?: string | null
          empresa_id?: string
          estoque_item_id?: string | null
          id?: string
          identificador?: string | null
          lembrete_em?: string | null
          licenca_id?: string | null
          linha_id?: string | null
          observacao?: string | null
          ordem?: number
          recurso_id?: string | null
          status?: string
          sugerido_por?: string
          tipo: string
          titulo: string
        }
        Update: {
          ativo_id?: string | null
          ativos_extras?: NonNullable<Json>
          catalogo_id?: string | null
          chamado_id?: string
          concluido_em?: string | null
          concluido_por?: string | null
          condicao?: string | null
          criado_em?: string
          criado_por?: string | null
          destino?: string | null
          destino_colaborador_id?: string | null
          detalhe?: string | null
          empresa_id?: string
          estoque_item_id?: string | null
          id?: string
          identificador?: string | null
          lembrete_em?: string | null
          licenca_id?: string | null
          linha_id?: string | null
          observacao?: string | null
          ordem?: number
          recurso_id?: string | null
          status?: string
          sugerido_por?: string
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "processo_itens_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_catalogo_id_fkey"
            columns: ["catalogo_id"]
            isOneToOne: false
            referencedRelation: "catalogo_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_concluido_por_fkey"
            columns: ["concluido_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_destino_colaborador_id_fkey"
            columns: ["destino_colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_estoque_item_id_fkey"
            columns: ["estoque_item_id"]
            isOneToOne: false
            referencedRelation: "estoque_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_licenca_id_fkey"
            columns: ["licenca_id"]
            isOneToOne: false
            referencedRelation: "licencas_software"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_linha_id_fkey"
            columns: ["linha_id"]
            isOneToOne: false
            referencedRelation: "linhas_telefonicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "processo_itens_recurso_id_fkey"
            columns: ["recurso_id"]
            isOneToOne: false
            referencedRelation: "colaborador_recursos"
            referencedColumns: ["id"]
          },
        ]
      }
      rateios: {
        Row: {
          criado_em: string
          criado_por: string | null
          departamento_id: string
          empresa_id: string
          id: string
          origem_id: string
          origem_tipo: string
          percentual: number
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          criado_por?: string | null
          departamento_id: string
          empresa_id?: string
          id?: string
          origem_id: string
          origem_tipo: string
          percentual: number
        }
        Update: {
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string
          empresa_id?: string
          id?: string
          origem_id?: string
          origem_tipo?: string
          percentual?: number
        }
        Relationships: [
          {
            foreignKeyName: "rateios_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rateios_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rateios_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimentos: {
        Row: {
          arquivo_caminho: string | null
          ativo_id: string | null
          baixa_id: string | null
          colaborador_id: string | null
          criado_em: string
          criado_por: string | null
          departamento_id: string | null
          descricao: string
          empresa_id: string
          fornecedor_id: string | null
          id: string
          observacoes: string | null
          pedido_id: string | null
          previsto_para: string | null
          recebido_em: string | null
          status: string
          tipo: string
          valor: number
          valor_recebido: number | null
        }
        ComputedFields: never
        Insert: {
          arquivo_caminho?: string | null
          ativo_id?: string | null
          baixa_id?: string | null
          colaborador_id?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          descricao: string
          empresa_id?: string
          fornecedor_id?: string | null
          id?: string
          observacoes?: string | null
          pedido_id?: string | null
          previsto_para?: string | null
          recebido_em?: string | null
          status?: string
          tipo: string
          valor: number
          valor_recebido?: number | null
        }
        Update: {
          arquivo_caminho?: string | null
          ativo_id?: string | null
          baixa_id?: string | null
          colaborador_id?: string | null
          criado_em?: string
          criado_por?: string | null
          departamento_id?: string | null
          descricao?: string
          empresa_id?: string
          fornecedor_id?: string | null
          id?: string
          observacoes?: string | null
          pedido_id?: string | null
          previsto_para?: string | null
          recebido_em?: string | null
          status?: string
          tipo?: string
          valor?: number
          valor_recebido?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "recebimentos_ativo_id_fkey"
            columns: ["ativo_id"]
            isOneToOne: false
            referencedRelation: "ativos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_baixa_id_fkey"
            columns: ["baixa_id"]
            isOneToOne: false
            referencedRelation: "ativo_baixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_departamento_id_fkey"
            columns: ["departamento_id"]
            isOneToOne: false
            referencedRelation: "departamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "fornecedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recebimentos_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "pedidos_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      sessao_empresa: {
        Row: {
          atualizada_em: string
          auth_user_id: string
          empresa_id: string
        }
        ComputedFields: never
        Insert: {
          atualizada_em?: string
          auth_user_id: string
          empresa_id: string
        }
        Update: {
          atualizada_em?: string
          auth_user_id?: string
          empresa_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessao_empresa_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      termos_responsabilidade: {
        Row: {
          aceite_colaborador_em: string | null
          aceite_colaborador_uid: string | null
          aceite_ti_em: string | null
          aceite_ti_por: string | null
          arquivo_url: string | null
          ativo_ids: Json | null
          cancelado_em: string | null
          cancelado_por: string | null
          cancelamento_motivo: string | null
          chamado_id: string | null
          codigo: string
          colaborador_cargo: string
          colaborador_id: string
          colaborador_matricula: string
          colaborador_nome: string
          colaborador_setor_nome: string
          contestacao_em: string | null
          contestacao_motivo: string | null
          contestacao_respondida_em: string | null
          contestacao_respondida_por: string | null
          contestacao_resposta: string | null
          data_assinatura: string | null
          data_emissao: string
          doc_codigo: string | null
          doc_referencia: string | null
          doc_titulo: string | null
          doc_versao: string | null
          empresa_id: string
          forma_assinatura: string
          hash_conteudo: string | null
          id: string
          itens: NonNullable<Json>
          local_unidade: string | null
          motivo_dispensa: string | null
          observacoes: string | null
          responsavel_ti_id: string
          responsavel_ti_nome: string
          status_assinatura: string
          substituido_por: string | null
          texto_clausula: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          aceite_colaborador_em?: string | null
          aceite_colaborador_uid?: string | null
          aceite_ti_em?: string | null
          aceite_ti_por?: string | null
          arquivo_url?: string | null
          ativo_ids?: Json | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          cancelamento_motivo?: string | null
          chamado_id?: string | null
          codigo: string
          colaborador_cargo: string
          colaborador_id: string
          colaborador_matricula: string
          colaborador_nome: string
          colaborador_setor_nome: string
          contestacao_em?: string | null
          contestacao_motivo?: string | null
          contestacao_respondida_em?: string | null
          contestacao_respondida_por?: string | null
          contestacao_resposta?: string | null
          data_assinatura?: string | null
          data_emissao?: string
          doc_codigo?: string | null
          doc_referencia?: string | null
          doc_titulo?: string | null
          doc_versao?: string | null
          empresa_id?: string
          forma_assinatura?: string
          hash_conteudo?: string | null
          id: string
          itens?: NonNullable<Json>
          local_unidade?: string | null
          motivo_dispensa?: string | null
          observacoes?: string | null
          responsavel_ti_id: string
          responsavel_ti_nome: string
          status_assinatura: string
          substituido_por?: string | null
          texto_clausula?: string | null
          tipo: string
        }
        Update: {
          aceite_colaborador_em?: string | null
          aceite_colaborador_uid?: string | null
          aceite_ti_em?: string | null
          aceite_ti_por?: string | null
          arquivo_url?: string | null
          ativo_ids?: Json | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          cancelamento_motivo?: string | null
          chamado_id?: string | null
          codigo?: string
          colaborador_cargo?: string
          colaborador_id?: string
          colaborador_matricula?: string
          colaborador_nome?: string
          colaborador_setor_nome?: string
          contestacao_em?: string | null
          contestacao_motivo?: string | null
          contestacao_respondida_em?: string | null
          contestacao_respondida_por?: string | null
          contestacao_resposta?: string | null
          data_assinatura?: string | null
          data_emissao?: string
          doc_codigo?: string | null
          doc_referencia?: string | null
          doc_titulo?: string | null
          doc_versao?: string | null
          empresa_id?: string
          forma_assinatura?: string
          hash_conteudo?: string | null
          id?: string
          itens?: NonNullable<Json>
          local_unidade?: string | null
          motivo_dispensa?: string | null
          observacoes?: string | null
          responsavel_ti_id?: string
          responsavel_ti_nome?: string
          status_assinatura?: string
          substituido_por?: string | null
          texto_clausula?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "termos_responsabilidade_aceite_ti_por_fkey"
            columns: ["aceite_ti_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_responsabilidade_cancelado_por_fkey"
            columns: ["cancelado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_responsabilidade_chamado_id_fkey"
            columns: ["chamado_id"]
            isOneToOne: false
            referencedRelation: "chamados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_responsabilidade_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_responsabilidade_contestacao_respondida_por_fkey"
            columns: ["contestacao_respondida_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_responsabilidade_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_responsabilidade_substituido_por_fkey"
            columns: ["substituido_por"]
            isOneToOne: false
            referencedRelation: "termos_responsabilidade"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades: {
        Row: {
          ativo: boolean
          cep: string | null
          cidade: string | null
          criado_em: string
          criado_por: string | null
          empresa_id: string
          endereco: string | null
          id: string
          nome: string
          observacoes: string | null
          uf: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cep?: string | null
          cidade?: string | null
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          endereco?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          uf?: string | null
        }
        Update: {
          ativo?: boolean
          cep?: string | null
          cidade?: string | null
          criado_em?: string
          criado_por?: string | null
          empresa_id?: string
          endereco?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          uf?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "unidades_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unidades_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      vinculos: {
        Row: {
          auth_user_id: string
          colaborador_id: string | null
          criado_em: string
          empresa_id: string
          papel: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id: string
          colaborador_id?: string | null
          criado_em?: string
          empresa_id: string
          papel: string
        }
        Update: {
          auth_user_id?: string
          colaborador_id?: string | null
          criado_em?: string
          empresa_id?: string
          papel?: string
        }
        Relationships: [
          {
            foreignKeyName: "vinculos_colaborador_id_fkey"
            columns: ["colaborador_id"]
            isOneToOne: false
            referencedRelation: "colaboradores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vinculos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      abrir_inventario: {
        Args: { p_local?: string; p_titulo: string; p_unidade?: string }
        Returns: string
      }
      abrir_manutencao: {
        Args: { p_ativo: string; p_dados: Json }
        Returns: string
      }
      aceitar_termo: { Args: { p_termo: string }; Returns: Json }
      acessos_da_pessoa: {
        Args: { p_colaborador: string }
        Returns: {
          empresa_id: string
          empresa_nome: string
          papel: string
          propria: boolean
        }[]
      }
      admin_da_principal: {
        Args: { p_conta: string; p_uid: string }
        Returns: boolean
      }
      ajustar_assentos_licenca: {
        Args: {
          p_licenca: string
          p_motivo?: string
          p_total: number
          p_valor_mensal?: number
        }
        Returns: undefined
      }
      ajustar_responsaveis_conta: {
        Args: { p_conta: string }
        Returns: undefined
      }
      alocar_licenca: {
        Args: { p_colaborador: string; p_licenca: string }
        Returns: Json
      }
      anonimizar_colaborador: {
        Args: { p_colaborador: string }
        Returns: undefined
      }
      aprovar_pedido: {
        Args: {
          p_aprovador: string
          p_escolhidas?: Json
          p_forma: string
          p_obs?: string
          p_pedido: string
        }
        Returns: undefined
      }
      assentos_da_conta: { Args: { p_conta: string }; Returns: number }
      assentos_por_empresa: {
        Args: { p_conta: string }
        Returns: {
          assentos: number
          empresa_id: string
          empresa_nome: string
        }[]
      }
      ativos_contabeis: {
        Args: Record<PropertyKey, never>
        Returns: {
          baixas: Json
          categoria: string
          fiscal: Json
          grupo_depreciacao: string
          id: string
          marca: string
          modelo: string
          nome: string
          notas: Json
          setor_id: string
          status: string
          tag: string
        }[]
      }
      ativos_visiveis: {
        Args: Record<PropertyKey, never>
        Returns: {
          categoria: string
          created_at: string
          custodiante_id: string | null
          custom_fields: Json | null
          data_entrega_atual: string | null
          empresa_id: string
          fiscal: Json | null
          fornecedor_id: string | null
          grupo_depreciacao: string | null
          id: string
          local_id: string | null
          localizacao_fisica: string
          marca: string
          modelo: string
          natureza: string | null
          natureza_manual: boolean
          natureza_motivo: string | null
          nome: string
          observacoes: string | null
          pedido_id: string | null
          serial_number: string | null
          setor_id: string | null
          sistema_operacional: string | null
          status: string
          tag: string
          unidade_id: string | null
          uso_geral: boolean
        }[]
        SetofOptions: {
          from: "*"
          to: "ativos"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      atualizar_meu_contato: {
        Args: { p_foto: string; p_telefone: string }
        Returns: undefined
      }
      avaliar_chamado: {
        Args: { p_chamado: string; p_comentario?: string; p_nota: number }
        Returns: undefined
      }
      baixar_ativo: {
        Args: { p_ativo: string; p_dados: Json }
        Returns: string
      }
      cadastrar_conta_site: {
        Args: {
          p_cnpj: string
          p_dias?: number
          p_email: string
          p_empresa: string
          p_ip_hash: string
          p_nome: string
          p_plano?: string
          p_telefone: string
          p_termos?: string
        }
        Returns: Json
      }
      cancelar_cadastro_site: {
        Args: { p_conta: string; p_motivo: string }
        Returns: undefined
      }
      cancelar_chamado: {
        Args: { p_chamado: string; p_detalhe?: string; p_motivo: string }
        Returns: undefined
      }
      editar_meu_chamado: {
        Args: { p_chamado: string; p_descricao: string; p_titulo: string }
        Returns: undefined
      }
      cancelar_processo: {
        Args: {
          p_chamado: string
          p_ciente?: boolean
          p_detalhe: string
          p_motivo: string
        }
        Returns: undefined
      }
      cancelar_termo: {
        Args: { p_motivo: string; p_substituto?: string; p_termo: string }
        Returns: undefined
      }
      cancelar_termos_nao_assinados: {
        Args: { p_ativo?: string; p_chamado: string; p_motivo: string }
        Returns: undefined
      }
      categoria_ativo_sugerida: {
        Args: { p_categoria: string; p_nome: string; p_tipo: string }
        Returns: string
      }
      conceder_acesso: {
        Args: { p_colaborador: string; p_empresa: string; p_papel: string }
        Returns: undefined
      }
      concluir_offboarding: { Args: { p_chamado: string }; Returns: Json }
      concluir_processo: { Args: { p_chamado: string }; Returns: Json }
      conferir_limite: {
        Args: { p_mais?: number; p_recurso: string }
        Returns: undefined
      }
      conta_do_responsavel: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      conta_pode_gravar: { Args: { p_empresa: string }; Returns: boolean }
      conta_tem_acesso: {
        Args: { p_pago_ate: string; p_situacao: string; p_teste_ate: string }
        Returns: boolean
      }
      contas_parecidas: {
        Args: { p_cnpj: string; p_conta: string; p_dominio: string }
        Returns: {
          id: string
          motivo: string
          nome: string
        }[]
      }
      contestar_termo: {
        Args: { p_motivo: string; p_termo: string }
        Returns: undefined
      }
      contratos_resumo: {
        Args: Record<PropertyKey, never>
        Returns: {
          fim: string
          fornecedor_id: string
          id: string
          inicio: string
          periodicidade: string
          status: string
          tipo: string
          valor: number
        }[]
      }
      contratos_visiveis: {
        Args: Record<PropertyKey, never>
        Returns: {
          arquivo_caminho: string | null
          aviso_cancelamento_dias: number | null
          cartao_final: string | null
          categoria_despesa: string | null
          centro_custo: string | null
          contato_suporte: string | null
          criado_em: string
          criado_por: string | null
          departamento_id: string | null
          descricao: string
          detalhes: NonNullable<Json>
          dia_vencimento: number
          empresa_id: string
          encerrado_em: string | null
          encerrado_por: string | null
          encerramento_motivo: string | null
          fim: string | null
          forma_pagamento: string | null
          fornecedor_id: string
          id: string
          inicio: string
          moeda: string
          multa_cancelamento: string | null
          numero: string | null
          observacoes: string | null
          pagamento_titular: string | null
          periodicidade: string
          reajuste_indice: string | null
          reajuste_mes: number | null
          renovacao_automatica: boolean
          renovado_de: string | null
          responsavel_id: string | null
          sla: string | null
          status: string
          tipo: string
          unidade_id: string | null
          valor: number
          valor_moeda: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "contratos"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      corrigir_item_processo: {
        Args: {
          p_identificador?: string
          p_item: string
          p_observacao?: string
        }
        Returns: undefined
      }
      criar_empresa: {
        Args: {
          p_cep?: string
          p_cidade_uf?: string
          p_cnpj?: string
          p_endereco?: string
          p_logo?: string
          p_nome: string
          p_razao_social?: string
        }
        Returns: string
      }
      criar_empresa_inicial: {
        Args: { p_cnpj?: string; p_conta: string; p_nome: string }
        Returns: string
      }
      criar_local: {
        Args: { p_nome: string; p_unidade?: string }
        Returns: string
      }
      custos_area_gestor: {
        Args: { p_ano: number }
        Returns: {
          a_pagar: number
          area: string
          categoria: string
          previsto: number
          realizado: number
        }[]
      }
      custos_da_minha_area: {
        Args: { p_ano: number }
        Returns: {
          area: string
          categoria: string
          previsto: number
          realizado: number
        }[]
      }
      dar_acesso_empresa: {
        Args: { p_empresa: string; p_papel: string; p_uid: string }
        Returns: string
      }
      definir_admin_conta: {
        Args: { p_admin: boolean; p_colaborador: string }
        Returns: undefined
      }
      definir_situacao_empresa: {
        Args: { p_ativa: boolean; p_empresa: string }
        Returns: undefined
      }
      desfazer_equipamento_processo: {
        Args: { p_item: string; p_motivo: string }
        Returns: undefined
      }
      desfazer_item_processo: {
        Args: { p_dados?: Json; p_item: string; p_motivo: string }
        Returns: undefined
      }
      desfazer_pagamento: {
        Args: { p_fatura: string; p_motivo: string }
        Returns: undefined
      }
      dia_no_mes: { Args: { p_comp: string; p_dia: number }; Returns: string }
      dispensar_assinatura_termo: {
        Args: { p_motivo: string; p_termo: string }
        Returns: undefined
      }
      documento_da_empresa: { Args: { p_nome: string }; Returns: boolean }
      dominio_do_email: { Args: { p_email: string }; Returns: string }
      dominio_publico: { Args: { p_dominio: string }; Returns: boolean }
      editar_empresa: {
        Args: {
          p_cnpj?: string
          p_empresa: string
          p_logo?: string
          p_nome: string
        }
        Returns: undefined
      }
      eh_dono_da_empresa: {
        Args: { p_empresa: string; p_uid: string }
        Returns: boolean
      }
      email_da_plataforma: { Args: { p_email: string }; Returns: boolean }
      empresa_atual: { Args: Record<PropertyKey, never>; Returns: string }
      empresas_principais: {
        Args: Record<PropertyKey, never>
        Returns: {
          empresa_id: string
        }[]
      }
      encerrar_manutencao: {
        Args: { p_dados?: Json; p_manutencao: string; p_status: string }
        Returns: undefined
      }
      equipe_da_conta: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_conta: boolean
          colaborador_id: string
          empresa_id: string
          empresa_nome: string
          papel: string
          propria: boolean
        }[]
      }
      estornar_baixa: {
        Args: { p_baixa: string; p_motivo: string }
        Returns: undefined
      }
      exigir_email_livre: { Args: { p_email: string }; Returns: undefined }
      exigir_empresa_da_conta: { Args: { p_empresa: string }; Returns: string }
      exigir_empresa_principal: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      exigir_limite: {
        Args: { p_conta: string; p_mais?: number; p_recurso: string }
        Returns: undefined
      }
      exigir_mesma_empresa: {
        Args: { p_id: string; p_tabela: unknown }
        Returns: undefined
      }
      exigir_plataforma: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      exigir_responsavel: { Args: Record<PropertyKey, never>; Returns: string }
      exportar_dados_conta: { Args: Record<PropertyKey, never>; Returns: Json }
      fechar_imobilizado: {
        Args: { p_ano: number; p_foto: Json }
        Returns: string
      }
      fechar_inventario: {
        Args: { p_atualizar_locais?: boolean; p_id: string }
        Returns: Json
      }
      fornecedor_publico: { Args: Record<PropertyKey, never>; Returns: Json }
      gerar_avisos_assinatura: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      gerar_faturas_previstas: { Args: { p_hoje?: string }; Returns: number }
      gerar_faturas_previstas_empresa: {
        Args: { p_hoje?: string }
        Returns: number
      }
      iniciar_uso_real: {
        Args: { p_apagar_estrutura?: boolean; p_confirmacao: string }
        Returns: Json
      }
      liberar_assento: {
        Args: { p_colaborador: string; p_licenca: string; p_motivo: string }
        Returns: Json
      }
      licencas_resumo: {
        Args: Record<PropertyKey, never>
        Returns: {
          fornecedor_id: string
          id: string
          nome: string
        }[]
      }
      licencas_visiveis: {
        Args: Record<PropertyKey, never>
        Returns: {
          anexo_caminho: string | null
          anexo_nome: string | null
          assentos_totais: number
          aviso_cancelamento_dias: number | null
          cartao_final: string | null
          categoria_despesa: string
          centro_custo: string | null
          colaboradores_ids: Json | null
          comprado_direto: boolean
          created_at: string
          data_renovacao: string | null
          departamento_id: string | null
          dia_vencimento: number
          empresa_id: string
          fabricante: string | null
          forma_cobranca: string
          forma_pagamento: string | null
          fornecedor: string
          fornecedor_id: string | null
          id: string
          inativacao_motivo: string | null
          inativada_em: string | null
          inativada_por: string | null
          moeda: string
          nome: string
          observacoes: string | null
          pagamento_titular: string | null
          preco_por_assento: boolean
          renovacao_automatica: boolean
          responsavel_id: string | null
          status: string
          tipo_cobranca: string | null
          tipo_licenciamento: string
          url_painel: string | null
          valor_assento: number | null
          valor_mensal: number
          valor_moeda: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "licencas_software"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      limpar_base: {
        Args: { p_confirmacao: string; p_manter_email?: string }
        Returns: undefined
      }
      listar_empresas_conta: {
        Args: Record<PropertyKey, never>
        Returns: {
          acessos: number
          atual: boolean
          cnpj: string
          criada_em: string
          id: string
          logo_url: string
          nome: string
          pessoas: number
          razao_social: string
          situacao: string
          tenho_acesso: boolean
        }[]
      }
      listar_locais: {
        Args: Record<PropertyKey, never>
        Returns: {
          ativo: boolean
          id: string
          nome: string
          unidade_id: string
          unidade_nome: string
        }[]
      }
      login_da_pessoa: { Args: { p_colaborador: string }; Returns: string }
      mensagem_so_leitura: { Args: Record<PropertyKey, never>; Returns: string }
      meu_colaborador_id: { Args: Record<PropertyKey, never>; Returns: string }
      meu_gestor_nome: { Args: Record<PropertyKey, never>; Returns: string | null }
      meu_acesso_encerrado: { Args: Record<PropertyKey, never>; Returns: boolean }
      meu_nivel: { Args: Record<PropertyKey, never>; Returns: number }
      meu_papel: { Args: Record<PropertyKey, never>; Returns: string }
      minha_assinatura: { Args: Record<PropertyKey, never>; Returns: Json }
      minha_conta: {
        Args: Record<PropertyKey, never>
        Returns: {
          conta_id: string
          conta_nome: string
          dias_atraso: number
          dias_restantes: number
          motivo: string
          pago_ate: string
          plano: string
          plano_nome: string
          situacao: string
          sou_responsavel: boolean
          teste_ate: string
        }[]
      }
      minhas_empresas: {
        Args: Record<PropertyKey, never>
        Returns: {
          atual: boolean
          id: string
          nome: string
          papel: string
        }[]
      }
      modo_sistema_entrar: { Args: { p_empresa: string }; Returns: Json }
      modo_sistema_sair: { Args: { p: Json }; Returns: undefined }
      monitor_ampliado: { Args: Record<PropertyKey, never>; Returns: Json }
      monitor_avaliar: {
        Args: { p_agora?: string; p_empresa: string }
        Returns: Json
      }
      monitor_avaliar_todas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      monitor_config_da: {
        Args: { p_empresa: string }
        Returns: {
          agente_link: string | null
          atualizado_em: string
          bateria_min_pct: number
          chave_gerada_em: string | null
          chave_hash: string | null
          chave_prefixo: string | null
          critico_abre_chamado: boolean
          disco_abre_pct: number
          disco_fecha_pct: number
          empresa_id: string
          expediente_dias: number[]
          expediente_fim: number
          expediente_inicio: number
          fuso: string
          instavel_janela_min: number
          instavel_quedas: number
          leituras_seguidas: number
          mem_abre_pct: number
          mem_fecha_pct: number
          mem_leituras_seguidas: number
          mesh_url: string | null
          queda_espera_min: number
          queda_janela_min: number
          queda_pct: number
          sem_contato_dias: number
          tol_expediente_min: number
          tol_sempre_min: number
          ultimo_recebimento: string | null
          windows_dias: number
        }
        SetofOptions: {
          from: "*"
          to: "monitor_config"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      monitor_criar_chamado: {
        Args: { p_alerta: string; p_autor: string }
        Returns: string
      }
      monitor_empresas_visiveis: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      monitor_exigir_ti: { Args: { p_so_admin?: boolean }; Returns: undefined }
      monitor_fechar_alerta: { Args: { p_alerta: string }; Returns: undefined }
      monitor_ficha: { Args: { p_dispositivo: string }; Returns: Json }
      monitor_gemeo: { Args: { p_disp: string }; Returns: string }
      monitor_gerar_chave: { Args: Record<PropertyKey, never>; Returns: string }
      monitor_gravar_ampliado: {
        Args: {
          a: Json
          p_agora: string
          p_cfg: Omit<
            Database["public"]["Tables"]["monitor_config"]["Row"],
            Database["public"]["Tables"]["monitor_config"]["ComputedFields"]
          >
          p_disp: string
          p_leitura: boolean
        }
        Returns: undefined
      }
      monitor_gravar_dispositivo: {
        Args: {
          d: Json
          p_agora: string
          p_cfg: Omit<
            Database["public"]["Tables"]["monitor_config"]["Row"],
            Database["public"]["Tables"]["monitor_config"]["ComputedFields"]
          >
          p_leitura: boolean
        }
        Returns: undefined
      }
      monitor_inicio_expediente: {
        Args: {
          p_cfg: Omit<
            Database["public"]["Tables"]["monitor_config"]["Row"],
            Database["public"]["Tables"]["monitor_config"]["ComputedFields"]
          >
          p_ts: string
        }
        Returns: string
      }
      monitor_mudar_conexao: {
        Args: {
          p_cfg: Omit<
            Database["public"]["Tables"]["monitor_config"]["Row"],
            Database["public"]["Tables"]["monitor_config"]["ComputedFields"]
          >
          p_contato?: string
          p_em: string
          p_node: string
          p_online: boolean
        }
        Returns: undefined
      }
      monitor_no_expediente: {
        Args: {
          p_cfg: Omit<
            Database["public"]["Tables"]["monitor_config"]["Row"],
            Database["public"]["Tables"]["monitor_config"]["ComputedFields"]
          >
          p_ts: string
        }
        Returns: boolean
      }
      monitor_nome_maquina: {
        Args: { p_host: string; p_nome: string }
        Returns: string
      }
      monitor_norm_nome: { Args: { p: string }; Returns: string }
      monitor_nota_chamado: {
        Args: { p_chamado: string; p_texto: string }
        Returns: undefined
      }
      monitor_num: { Args: { p: string }; Returns: number }
      monitor_painel: { Args: Record<PropertyKey, never>; Returns: Json }
      monitor_painel_conta: { Args: Record<PropertyKey, never>; Returns: Json }
      monitor_pode_transferir: {
        Args: { p_novo_criado: string; p_offline: string; p_online: boolean }
        Returns: boolean
      }
      monitor_receber: {
        Args: { p_chave: string; p_dados: Json }
        Returns: Json
      }
      monitor_registrar_ignorado: {
        Args: {
          p_agora: string
          p_desde: string
          p_detalhe: string
          p_disp: string
          p_empresa: string
          p_local: string
          p_tipo: string
        }
        Returns: undefined
      }
      monitor_remover_silencio: {
        Args: { p_silencio: string }
        Returns: undefined
      }
      monitor_salvar_config: { Args: { p: Json }; Returns: undefined }
      monitor_serie_ok: { Args: { p: string }; Returns: string }
      monitor_silenciar: {
        Args: {
          p_alerta: string
          p_ate: string
          p_dispositivo: string
          p_local: string
          p_motivo: string
        }
        Returns: string
      }
      monitor_tipo_conta: {
        Args: { p_conta: string; p_host?: string }
        Returns: string
      }
      monitor_transferir_reinstalados: {
        Args: {
          p_agora: string
          p_cfg: Omit<
            Database["public"]["Tables"]["monitor_config"]["Row"],
            Database["public"]["Tables"]["monitor_config"]["ComputedFields"]
          >
        }
        Returns: number
      }
      monitor_trocar_vigilancia: {
        Args: { p_dispositivo: string; p_vigilancia: string }
        Returns: undefined
      }
      monitor_ts: { Args: { p: string }; Returns: string }
      monitor_vigilancia_sugerida: {
        Args: { p_ativo: string }
        Returns: string
      }
      monitor_passar_ficha: {
        Args: { p_dispositivo: string }
        Returns: undefined
      }
      monitor_vincular: {
        Args: { p_ativo: string; p_dispositivo: string }
        Returns: undefined
      }
      monitor_vincular_ficha_nova: {
        Args: { p_ativo: string; p_dispositivo: string }
        Returns: undefined
      }
      monitor_vinculo_usuario: {
        Args: { p_conta: string; p_custodiante: string; p_empresa: string }
        Returns: Json
      }
      monitor_virar_chamado: { Args: { p_alerta: string }; Returns: string }
      motivo_sem_senha: {
        Args: { p_acao?: string; p_colaborador: string }
        Returns: string
      }
      mudar_status_pedido: {
        Args: { p_acao: string; p_motivo?: string; p_pedido: string }
        Returns: undefined
      }
      nf_de_ativo_visivel: { Args: { p_nome: string }; Returns: boolean }
      nivel_do_cadastro: {
        Args: { p_colaborador: string; p_papel?: string }
        Returns: number
      }
      nivel_papel: { Args: { p_papel: string }; Returns: number }
      nova_conta: {
        Args: {
          p_cnpj: string
          p_dias: number
          p_email: string
          p_nome: string
          p_origem: string
          p_plano: string
          p_responsavel: string
          p_telefone: string
          p_teste: boolean
        }
        Returns: string
      }
      numero_br: { Args: { p: number }; Returns: string }
      pastas_documento: { Args: { p_nome: string }; Returns: string[] }
      pedidos_solicitados: {
        Args: Record<PropertyKey, never>
        Returns: {
          area: string
          atualizado_em: string
          categoria: string
          chamado_id: string
          codigo: string
          colaborador_destino_id: string
          criado_em: string
          eventos: Json
          id: string
          itens: Json
          justificativa: string
          motivo: string
          necessario_em: string
          processo_item_id: string
          solicitante_id: string
          status: string
          titulo: string
        }[]
      }
      pedidos_visiveis: {
        Args: Record<PropertyKey, never>
        Returns: {
          aprovacao_forma: string
          aprovacao_obs: string
          aprovado_em: string
          aprovado_gestor_em: string
          aprovado_gestor_por: string
          aprovado_por: string
          aprovador_id: string
          aprovador_nome: string
          area: string
          atualizado_em: string
          categoria: string
          chamado_id: string
          codigo: string
          colaborador_destino_id: string
          cotacao_reaberta: boolean
          criado_em: string
          destino_nome: string
          eventos: Json
          gestor_id: string
          gestor_nome: string
          id: string
          itens: Json
          justificativa: string
          link_compra: string
          loja_compra: string
          motivo: string
          necessario_em: string
          processo_item_id: string
          solicitante_id: string
          solicitante_nome: string
          status: string
          tipo_pedido: string
          titulo: string
        }[]
      }
      pedir_assinatura: {
        Args: { p_observacao?: string; p_termos?: string; p_tipo: string }
        Returns: number
      }
      pessoas_para_aprovacao: {
        Args: Record<PropertyKey, never>
        Returns: {
          cargo: string
          id: string
          nome: string
        }[]
      }
      planos_site: {
        Args: Record<PropertyKey, never>
        Returns: {
          descricao: string
          destaque: boolean
          id: string
          inclui: string[]
          limite_empresas: number
          minimo_assentos: number
          nome: string
          preco_assento: number
        }[]
      }
      plataforma_admin_pendente: {
        Args: { p_colaborador: string }
        Returns: {
          auth_user_id: string
          email: string
          id: string
          nome: string
        }[]
      }
      plataforma_assumir_empresa: {
        Args: {
          p_colaborador?: string
          p_email?: string
          p_empresa: string
          p_nome?: string
        }
        Returns: Json
      }
      plataforma_atender_pedido: {
        Args: { p_pedido: number }
        Returns: undefined
      }
      plataforma_candidatos_empresa: {
        Args: { p_empresa: string }
        Returns: {
          colaborador_id: string
          desta_empresa: boolean
          email: string
          empresa_nome: string
          nome: string
          tem_login: boolean
        }[]
      }
      plataforma_conferir_email_admin: {
        Args: { p_colaborador: string; p_email: string }
        Returns: string
      }
      plataforma_conta: { Args: { p_conta: string }; Returns: Json }
      plataforma_conta_do_admin: {
        Args: { p_colaborador: string }
        Returns: string
      }
      plataforma_contas: {
        Args: Record<PropertyKey, never>
        Returns: {
          assentos: number
          ativos: number
          criada_em: string
          desconto_pct: number
          dominio: string
          email: string
          empresas: number
          id: string
          motivo: string
          nome: string
          origem: string
          pago_ate: string
          parecidas: number
          pedido: string
          plano: string
          plano_nome: string
          responsavel: string
          situacao: string
          teste_ate: string
          ultimo_acesso: string
          usuarios: number
          valor_estimado: number
        }[]
      }
      plataforma_contas_parecidas: {
        Args: { p_cnpj?: string; p_email: string }
        Returns: {
          id: string
          motivo: string
          nome: string
        }[]
      }
      plataforma_criar_admin: {
        Args: { p_email: string; p_empresa: string; p_nome: string }
        Returns: string
      }
      plataforma_criar_conta: {
        Args: {
          p_bairro?: string
          p_cep?: string
          p_cidade?: string
          p_cnpj?: string
          p_complemento?: string
          p_contato?: string
          p_dias?: number
          p_email?: string
          p_empresa?: string
          p_endereco?: string
          p_financeiro_email?: string
          p_financeiro_nome?: string
          p_financeiro_telefone?: string
          p_nome: string
          p_numero?: string
          p_origem_comercial?: string
          p_plano: string
          p_responsavel?: string
          p_telefone?: string
          p_teste?: boolean
          p_uf?: string
        }
        Returns: Json
      }
      plataforma_criar_empresa: {
        Args: { p_cnpj?: string; p_conta: string; p_nome: string }
        Returns: string
      }
      plataforma_definir_admin_conta: {
        Args: { p_admin: boolean; p_colaborador: string }
        Returns: undefined
      }
      plataforma_definir_desconto: {
        Args: { p_conta: string; p_pct: number }
        Returns: undefined
      }
      plataforma_definir_preco_conta: {
        Args: { p_conta: string; p_minimo: number; p_preco: number }
        Returns: undefined
      }
      plataforma_definir_principal: {
        Args: { p_empresa: string }
        Returns: undefined
      }
      plataforma_definir_situacao: {
        Args: { p_conta: string; p_motivo?: string; p_situacao: string }
        Returns: undefined
      }
      plataforma_definir_situacao_empresa: {
        Args: { p_ativa: boolean; p_empresa: string; p_motivo?: string }
        Returns: undefined
      }
      plataforma_minhas_empresas: {
        Args: Record<PropertyKey, never>
        Returns: {
          conta_id: string
          empresa_id: string
          empresa_nome: string
          outro_admin: boolean
        }[]
      }
      plataforma_mudar_plano: {
        Args: { p_conta: string; p_plano: string }
        Returns: undefined
      }
      plataforma_prorrogar_teste: {
        Args: { p_conta: string; p_dias: number }
        Returns: string
      }
      plataforma_registrar_evento: {
        Args: { p_acao: string; p_conta: string; p_detalhe?: Json }
        Returns: undefined
      }
      plataforma_registrar_pagamento: {
        Args: {
          p_ate: string
          p_conta: string
          p_de: string
          p_forma: string
          p_observacao?: string
          p_valor: number
        }
        Returns: number
      }
      plataforma_resumo: { Args: Record<PropertyKey, never>; Returns: Json }
      plataforma_sair_da_empresa: {
        Args: { p_empresa: string }
        Returns: undefined
      }
      plataforma_salvar_conta: {
        Args: {
          p_anotacoes: string
          p_bairro?: string
          p_cep?: string
          p_cidade?: string
          p_cnpj: string
          p_complemento?: string
          p_conta: string
          p_dominio?: string
          p_email: string
          p_endereco?: string
          p_financeiro_email?: string
          p_financeiro_nome?: string
          p_financeiro_telefone?: string
          p_nome: string
          p_numero?: string
          p_origem_comercial?: string
          p_responsavel: string
          p_telefone: string
          p_uf?: string
        }
        Returns: undefined
      }
      plataforma_salvar_fornecedor: { Args: { p: Json }; Returns: undefined }
      plataforma_salvar_plano: {
        Args: {
          p_ativo?: boolean
          p_id: string
          p_minimo: number
          p_nome: string
          p_preco_assento: number
          p_volume_a_partir?: number
          p_volume_desconto?: number
        }
        Returns: string
      }
      plataforma_salvar_plano_site: {
        Args: {
          p_descricao: string
          p_destaque: boolean
          p_id: string
          p_inclui: string[]
          p_limite_empresas: number
          p_visivel: boolean
        }
        Returns: undefined
      }
      plataforma_separar_empresa: {
        Args: {
          p_dias?: number
          p_empresa: string
          p_motivo?: string
          p_plano?: string
          p_teste?: boolean
        }
        Returns: string
      }
      plataforma_trocar_email_admin: {
        Args: { p_colaborador: string; p_email: string }
        Returns: undefined
      }
      pode_editar_material: { Args: { p_material: string }; Returns: boolean }
      pode_imobilizado: { Args: Record<PropertyKey, never>; Returns: boolean }
      pode_pedir_compra: { Args: Record<PropertyKey, never>; Returns: boolean }
      posso_ver_pedido: { Args: { p_pedido: string }; Returns: boolean }
      premissas_financeiras_ler: {
        Args: Record<PropertyKey, never>
        Returns: {
          premissas_financeiras: Json
          vida_util: Json
        }[]
      }
      preparar_admin_empresa: {
        Args: { p_email: string; p_empresa: string; p_nome: string }
        Returns: string
      }
      previa_uso_real: {
        Args: Record<PropertyKey, never>
        Returns: {
          grupo: string
          item: string
          quantidade: number
        }[]
      }
      proximo_numero: {
        Args: { p_empresa: string; p_tipo: string }
        Returns: number
      }
      reabrir_chamado: {
        Args: { p_chamado: string; p_motivo: string }
        Returns: undefined
      }
      reabrir_imobilizado: {
        Args: { p_ano: number; p_motivo: string }
        Returns: undefined
      }
      reabrir_processo: {
        Args: { p_chamado: string; p_motivo: string }
        Returns: undefined
      }
      receber_pedido: {
        Args: { p_dados?: Json; p_pedido: string }
        Returns: number
      }
      recorrente_cobranca: {
        Args: Record<PropertyKey, never>
        Returns: {
          anual: boolean
          id: string
          inicio_cobranca: string
          mes_cobranca: number
          origem: string
          valor_anterior: number
          valor_novo_desde: string
        }[]
      }
      recorrente_resumo: {
        Args: Record<PropertyKey, never>
        Returns: {
          categoria_despesa: string
          centro_custo: string
          departamento_id: string
          fim: string
          fornecedor_id: string
          id: string
          mensal: number
          nome: string
          origem: string
          reajuste_mes: number
          recorrente: boolean
          renova: boolean
          tipo: string
        }[]
      }
      registrar_aceite: {
        Args: {
          p_conta: string
          p_contexto: string
          p_email: string
          p_versao: string
        }
        Returns: undefined
      }
      registrar_admin_conta: {
        Args: { p_colaborador: string }
        Returns: undefined
      }
      registrar_compra_pedido: {
        Args: { p_dados: Json; p_pedido: string }
        Returns: string
      }
      registrar_evento_plataforma: {
        Args: { p_acao: string; p_conta: string; p_detalhe?: Json }
        Returns: undefined
      }
      registrar_item_processo: {
        Args: {
          p_dados?: Json
          p_item: string
          p_observacao?: string
          p_status: string
        }
        Returns: Json
      }
      registrar_pagamento_conta: {
        Args: {
          p_ate: string
          p_conta: string
          p_de: string
          p_forma: string
          p_observacao?: string
          p_origem?: string
          p_referencia?: string
          p_valor: number
        }
        Returns: number
      }
      relatorio_chamados: {
        Args: { p_fim: string; p_inicio: string }
        Returns: {
          avaliacao: number
          categoria: string
          codigo: string
          data_criacao: string
          empresa_id: string
          empresa_nome: string
          eventos: Json
          id: string
          primeira_resposta_em: string
          prioridade: string
          reaberturas: number
          resolvido_em: string
          sla: Json
          status: string
          tecnico_email: string
          tecnico_nome: string
          tipo: string
          titulo: string
        }[]
      }
      remover_acesso: {
        Args: { p_colaborador: string; p_empresa: string }
        Returns: undefined
      }
      renovar_contrato: {
        Args: {
          p_contrato: string
          p_fim: string
          p_inicio: string
          p_numero?: string
          p_valor: number
        }
        Returns: string
      }
      resolver_chamado: {
        Args: {
          p_causa: string
          p_chamado: string
          p_proximo_passo?: string
          p_solucao: string
          p_tempo_min?: number
          p_tipo: string
        }
        Returns: undefined
      }
      responder_contestacao: {
        Args: { p_resposta: string; p_termo: string }
        Returns: undefined
      }
      responsaveis_da_conta: { Args: { p_conta: string }; Returns: number }
      responsavel_se_faltar: {
        Args: { p_conta: string; p_uid: string }
        Returns: undefined
      }
      revogar_licenca: {
        Args: { p_colaborador: string; p_licenca: string }
        Returns: Json
      }
      salvar_contrato: {
        Args: { p_contrato: Json; p_itens?: Json }
        Returns: undefined
      }
      salvar_premissas_financeiras: {
        Args: { p_premissas: Json; p_vida_util: Json }
        Returns: undefined
      }
      salvar_rateio: {
        Args: { p_linhas: Json; p_origem_id: string; p_origem_tipo: string }
        Returns: undefined
      }
      situacao_da_conta: { Args: { p_conta: string }; Returns: string }
      situacao_efetiva:
        | { Args: { p_situacao: string; p_teste_ate: string }; Returns: string }
        | {
            Args: {
              p_pago_ate: string
              p_situacao: string
              p_teste_ate: string
            }
            Returns: string
          }
      solicitar_compra: {
        Args: { p_itens: Json; p_pedido: Json }
        Returns: string
      }
      sou_admin_conta: { Args: { p_conta?: string }; Returns: boolean }
      sou_gestor: { Args: Record<PropertyKey, never>; Returns: boolean }
      sou_plataforma: { Args: Record<PropertyKey, never>; Returns: boolean }
      sugerir_dominio_empresa: {
        Args: { p_email: string; p_empresa: string }
        Returns: undefined
      }
      transferir_custodia: {
        Args: {
          p_ativo: string
          p_data?: string
          p_motivo?: string
          p_observacao?: string
          p_para?: string
        }
        Returns: undefined
      }
      trocar_empresa: { Args: { p_empresa: string }; Returns: string }
      trocar_meu_plano: { Args: { p_plano: string }; Returns: string }
      unidades_para_locais: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          nome: string
        }[]
      }
      uso_da_conta: {
        Args: { p_conta: string }
        Returns: {
          ativos: number
          empresas: number
          usuarios: number
        }[]
      }
      usuarios_da_empresa: {
        Args: Record<PropertyKey, never>
        Returns: {
          colaborador_id: string
          eh_dono: boolean
          empresas: number
          motivo_senha: string
          origem: string
          pode_alterar: boolean
        }[]
      }
      uuid_generate_v1: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_generate_v1mc: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_generate_v3: {
        Args: { name: string; namespace: string }
        Returns: string
      }
      uuid_generate_v4: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_generate_v5: {
        Args: { name: string; namespace: string }
        Returns: string
      }
      uuid_nil: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_ns_dns: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_ns_oid: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_ns_url: { Args: Record<PropertyKey, never>; Returns: string }
      uuid_ns_x500: { Args: Record<PropertyKey, never>; Returns: string }
      valor_da_conta: { Args: { p_conta: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
