
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "accounts": {
                  Row: {
                    "account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"allow_manual_posting": boolean,"code": string,"created_at": string,"created_by": string | null,"currency_code": string | null,"description": string | null,"id": string,"is_active": boolean,"name": string,"organization_id": string,"parent_id": string | null,"system_key": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"allow_manual_posting"?: boolean,"code": string,"created_at"?: string,"created_by"?: string | null,"currency_code"?: string | null,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"organization_id": string,"parent_id"?: string | null,"system_key"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_subtype"?: Database["public"]['Enums']["account_subtype"],"account_type"?: Database["public"]['Enums']["account_type"],"allow_manual_posting"?: boolean,"code"?: string,"created_at"?: string,"created_by"?: string | null,"currency_code"?: string | null,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"organization_id"?: string,"parent_id"?: string | null,"system_key"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "accounts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "accounts_parent_id_organization_id_fkey"
      columns: ["parent_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "accounts_parent_id_organization_id_fkey"
      columns: ["parent_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"allocations": {
                  Row: {
                    "allocation_date": string,"amount": number,"created_at": string,"created_by": string | null,"fx_gain_loss": number,"id": string,"journal_entry_id": string,"organization_id": string,"reversed_at": string | null,"source_document_id": string,"target_document_id": string,"withholding_amount": number,"withholding_code_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_date": string,"amount": number,"created_at"?: string,"created_by"?: string | null,"fx_gain_loss"?: number,"id"?: string,"journal_entry_id": string,"organization_id": string,"reversed_at"?: string | null,"source_document_id": string,"target_document_id": string,"withholding_amount"?: number,"withholding_code_id"?: string | null
                  }
                  Update: {
                    "allocation_date"?: string,"amount"?: number,"created_at"?: string,"created_by"?: string | null,"fx_gain_loss"?: number,"id"?: string,"journal_entry_id"?: string,"organization_id"?: string,"reversed_at"?: string | null,"source_document_id"?: string,"target_document_id"?: string,"withholding_amount"?: number,"withholding_code_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "allocations_journal_entry_id_organization_id_fkey"
      columns: ["journal_entry_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "allocations_source_document_id_organization_id_fkey"
      columns: ["source_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "allocations_target_document_id_organization_id_fkey"
      columns: ["target_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "allocations_withholding_code_id_organization_id_fkey"
      columns: ["withholding_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"attachments": {
                  Row: {
                    "content_type": string,"created_at": string,"created_by": string | null,"document_id": string,"file_name": string,"id": string,"organization_id": string,"size_bytes": number,"storage_path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_type": string,"created_at"?: string,"created_by"?: string | null,"document_id": string,"file_name": string,"id"?: string,"organization_id": string,"size_bytes": number,"storage_path": string
                  }
                  Update: {
                    "content_type"?: string,"created_at"?: string,"created_by"?: string | null,"document_id"?: string,"file_name"?: string,"id"?: string,"organization_id"?: string,"size_bytes"?: number,"storage_path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attachments_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "attachments_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"changed_columns": (string)[],"id": number,"new_data": Json | null,"occurred_at": string,"old_data": Json | null,"organization_id": string | null,"record_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"changed_columns"?: (string)[],"id"?: never,"new_data"?: Json | null,"occurred_at"?: string,"old_data"?: Json | null,"organization_id"?: string | null,"record_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"changed_columns"?: (string)[],"id"?: never,"new_data"?: Json | null,"occurred_at"?: string,"old_data"?: Json | null,"organization_id"?: string | null,"record_id"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"bank_accounts": {
                  Row: {
                    "account_id": string,"account_number_last4": string | null,"created_at": string,"created_by": string | null,"id": string,"institution": string | null,"organization_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"account_number_last4"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"institution"?: string | null,"organization_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"account_number_last4"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"institution"?: string | null,"organization_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_accounts_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "bank_accounts_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_accounts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"bank_reconciliation_lines": {
                  Row: {
                    "id": string,"journal_line_id": string,"organization_id": string,"reconciliation_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"journal_line_id": string,"organization_id": string,"reconciliation_id": string
                  }
                  Update: {
                    "id"?: string,"journal_line_id"?: string,"organization_id"?: string,"reconciliation_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_reconciliation_lines_journal_line_id_organization_id_fkey"
      columns: ["journal_line_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_lines"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_reconciliation_lines_reconciliation_id_organization_i_fkey"
      columns: ["reconciliation_id","organization_id"]
isOneToOne: false
      referencedRelation: "bank_reconciliations"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"bank_reconciliations": {
                  Row: {
                    "account_id": string,"cleared_balance": number | null,"completed_at": string | null,"completed_by": string | null,"created_at": string,"created_by": string | null,"id": string,"opening_balance": number,"organization_id": string,"statement_end_date": string,"statement_ending_balance": number,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"cleared_balance"?: number | null,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"opening_balance": number,"organization_id": string,"statement_end_date": string,"statement_ending_balance": number,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"cleared_balance"?: number | null,"completed_at"?: string | null,"completed_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"opening_balance"?: number,"organization_id"?: string,"statement_end_date"?: string,"statement_ending_balance"?: number,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_reconciliations_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "bank_reconciliations_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_reconciliations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"bank_rules": {
                  Row: {
                    "account_id": string | null,"amount_max": number | null,"amount_min": number | null,"category_account_id": string,"contact_id": string | null,"created_at": string,"created_by": string | null,"direction": string,"id": string,"is_active": boolean,"match_text": string,"name": string,"organization_id": string,"priority": number,"tax_code_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"amount_max"?: number | null,"amount_min"?: number | null,"category_account_id": string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"id"?: string,"is_active"?: boolean,"match_text": string,"name": string,"organization_id": string,"priority"?: number,"tax_code_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_id"?: string | null,"amount_max"?: number | null,"amount_min"?: number | null,"category_account_id"?: string,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"id"?: string,"is_active"?: boolean,"match_text"?: string,"name"?: string,"organization_id"?: string,"priority"?: number,"tax_code_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_rules_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "bank_rules_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_rules_category_account_id_organization_id_fkey"
      columns: ["category_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "bank_rules_category_account_id_organization_id_fkey"
      columns: ["category_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_rules_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_rules_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_rules_tax_code_id_organization_id_fkey"
      columns: ["tax_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"bank_statement_imports": {
                  Row: {
                    "account_id": string,"created_at": string,"created_by": string | null,"file_name": string,"format": string,"id": string,"organization_id": string,"rows_imported": number,"rows_skipped_duplicate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"created_by"?: string | null,"file_name": string,"format": string,"id"?: string,"organization_id": string,"rows_imported"?: number,"rows_skipped_duplicate"?: number
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"created_by"?: string | null,"file_name"?: string,"format"?: string,"id"?: string,"organization_id"?: string,"rows_imported"?: number,"rows_skipped_duplicate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_statement_imports_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "bank_statement_imports_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_statement_imports_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"bank_transaction_matches": {
                  Row: {
                    "bank_transaction_id": string,"created_at": string,"created_by": string | null,"id": string,"journal_line_id": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bank_transaction_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"journal_line_id": string,"organization_id": string
                  }
                  Update: {
                    "bank_transaction_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"journal_line_id"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_transaction_matches_bank_transaction_id_organization__fkey"
      columns: ["bank_transaction_id","organization_id"]
isOneToOne: false
      referencedRelation: "bank_transactions"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_transaction_matches_journal_line_id_organization_id_fkey"
      columns: ["journal_line_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_lines"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"bank_transactions": {
                  Row: {
                    "account_id": string,"amount": number,"created_at": string,"dedupe_hash": string,"description": string,"document_id": string | null,"id": string,"import_id": string | null,"organization_id": string,"reference": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"rule_id": string | null,"status": string,"txn_date": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"created_at"?: string,"dedupe_hash": string,"description": string,"document_id"?: string | null,"id"?: string,"import_id"?: string | null,"organization_id": string,"reference"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rule_id"?: string | null,"status"?: string,"txn_date": string
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"created_at"?: string,"dedupe_hash"?: string,"description"?: string,"document_id"?: string | null,"id"?: string,"import_id"?: string | null,"organization_id"?: string,"reference"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"rule_id"?: string | null,"status"?: string,"txn_date"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bank_transactions_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "bank_transactions_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_transactions_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_transactions_import_id_organization_id_fkey"
      columns: ["import_id","organization_id"]
isOneToOne: false
      referencedRelation: "bank_statement_imports"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bank_transactions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bank_transactions_rule_id_organization_id_fkey"
      columns: ["rule_id","organization_id"]
isOneToOne: false
      referencedRelation: "bank_rules"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"bom_components": {
                  Row: {
                    "bom_id": string,"id": string,"item_id": string,"line_no": number,"organization_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bom_id": string,"id"?: string,"item_id": string,"line_no": number,"organization_id": string,"quantity": number
                  }
                  Update: {
                    "bom_id"?: string,"id"?: string,"item_id"?: string,"line_no"?: number,"organization_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bom_components_bom_id_organization_id_fkey"
      columns: ["bom_id","organization_id"]
isOneToOne: false
      referencedRelation: "boms"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bom_components_item_id_organization_id_fkey"
      columns: ["item_id","organization_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"bom_operations": {
                  Row: {
                    "bom_id": string,"id": string,"line_no": number,"machine_id": string | null,"organization_id": string,"process_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "bom_id": string,"id"?: string,"line_no": number,"machine_id"?: string | null,"organization_id": string,"process_id": string,"quantity"?: number
                  }
                  Update: {
                    "bom_id"?: string,"id"?: string,"line_no"?: number,"machine_id"?: string | null,"organization_id"?: string,"process_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "bom_operations_bom_id_organization_id_fkey"
      columns: ["bom_id","organization_id"]
isOneToOne: false
      referencedRelation: "boms"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bom_operations_machine_id_organization_id_fkey"
      columns: ["machine_id","organization_id"]
isOneToOne: false
      referencedRelation: "fleet_assets"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "bom_operations_process_id_organization_id_fkey"
      columns: ["process_id","organization_id"]
isOneToOne: false
      referencedRelation: "processes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"boms": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_default": boolean,"item_id": string,"name": string,"notes": string | null,"organization_id": string,"output_quantity": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"item_id": string,"name": string,"notes"?: string | null,"organization_id": string,"output_quantity"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"item_id"?: string,"name"?: string,"notes"?: string | null,"organization_id"?: string,"output_quantity"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "boms_item_id_organization_id_fkey"
      columns: ["item_id","organization_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "boms_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"branches": {
                  Row: {
                    "branch_code": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_head_office": boolean,"name": string,"organization_id": string,"registered_address": NonNullable<Json>,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_code": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_head_office"?: boolean,"name": string,"organization_id": string,"registered_address"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "branch_code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_head_office"?: boolean,"name"?: string,"organization_id"?: string,"registered_address"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "branches_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_lines": {
                  Row: {
                    "account_id": string,"amount": number,"budget_id": string,"id": string,"organization_id": string,"period_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount": number,"budget_id": string,"id"?: string,"organization_id": string,"period_start": string
                  }
                  Update: {
                    "account_id"?: string,"amount"?: number,"budget_id"?: string,"id"?: string,"organization_id"?: string,"period_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_lines_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "budget_lines_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "budget_lines_budget_id_organization_id_fkey"
      columns: ["budget_id","organization_id"]
isOneToOne: false
      referencedRelation: "budgets"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"budgets": {
                  Row: {
                    "created_at": string,"created_by": string | null,"fiscal_year_start": string,"id": string,"name": string,"notes": string | null,"organization_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"fiscal_year_start": string,"id"?: string,"name": string,"notes"?: string | null,"organization_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"fiscal_year_start"?: string,"id"?: string,"name"?: string,"notes"?: string | null,"organization_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "budgets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"coa_template_accounts": {
                  Row: {
                    "account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"allow_manual_posting": boolean,"coa_template_id": string,"code": string,"id": string,"name": string,"requires_feature": string | null,"system_key": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"allow_manual_posting"?: boolean,"coa_template_id": string,"code": string,"id"?: string,"name": string,"requires_feature"?: string | null,"system_key"?: string | null
                  }
                  Update: {
                    "account_subtype"?: Database["public"]['Enums']["account_subtype"],"account_type"?: Database["public"]['Enums']["account_type"],"allow_manual_posting"?: boolean,"coa_template_id"?: string,"code"?: string,"id"?: string,"name"?: string,"requires_feature"?: string | null,"system_key"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "coa_template_accounts_coa_template_id_fkey"
      columns: ["coa_template_id"]
isOneToOne: false
      referencedRelation: "coa_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"coa_templates": {
                  Row: {
                    "country_code": string,"id": string,"is_default": boolean,"key": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "country_code": string,"id"?: string,"is_default"?: boolean,"key": string,"name": string
                  }
                  Update: {
                    "country_code"?: string,"id"?: string,"is_default"?: boolean,"key"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "coa_templates_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "tax_jurisdictions"
      referencedColumns: ["country_code"]
    }
                  ]
                },"contact_addresses": {
                  Row: {
                    "city": string,"contact_id": string,"country_code": string,"id": string,"is_default": boolean,"kind": string,"line1": string,"organization_id": string,"postal_code": string,"province": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string,"contact_id": string,"country_code"?: string,"id"?: string,"is_default"?: boolean,"kind": string,"line1"?: string,"organization_id": string,"postal_code"?: string,"province"?: string
                  }
                  Update: {
                    "city"?: string,"contact_id"?: string,"country_code"?: string,"id"?: string,"is_default"?: boolean,"kind"?: string,"line1"?: string,"organization_id"?: string,"postal_code"?: string,"province"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_addresses_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"contact_persons": {
                  Row: {
                    "contact_id": string,"email": string | null,"id": string,"is_primary": boolean,"name": string,"organization_id": string,"phone": string | null,"position": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id": string,"email"?: string | null,"id"?: string,"is_primary"?: boolean,"name": string,"organization_id": string,"phone"?: string | null,"position"?: string | null
                  }
                  Update: {
                    "contact_id"?: string,"email"?: string | null,"id"?: string,"is_primary"?: boolean,"name"?: string,"organization_id"?: string,"phone"?: string | null,"position"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_persons_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"contacts": {
                  Row: {
                    "company_name": string | null,"created_at": string,"created_by": string | null,"credit_limit": number | null,"currency_code": string,"default_purchase_withholding_code_id": string | null,"default_sales_withholding_code_id": string | null,"display_name": string,"email": string | null,"entity_type": string,"id": string,"is_active": boolean,"is_customer": boolean,"is_vendor": boolean,"is_withholding_agent": boolean,"notes": string | null,"organization_id": string,"payment_terms_id": string | null,"phone": string | null,"send_reminders": boolean,"tin": string | null,"tin_branch_code": string | null,"updated_at": string,"updated_by": string | null,"vat_status": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"credit_limit"?: number | null,"currency_code": string,"default_purchase_withholding_code_id"?: string | null,"default_sales_withholding_code_id"?: string | null,"display_name": string,"email"?: string | null,"entity_type"?: string,"id"?: string,"is_active"?: boolean,"is_customer"?: boolean,"is_vendor"?: boolean,"is_withholding_agent"?: boolean,"notes"?: string | null,"organization_id": string,"payment_terms_id"?: string | null,"phone"?: string | null,"send_reminders"?: boolean,"tin"?: string | null,"tin_branch_code"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_status"?: string,"website"?: string | null
                  }
                  Update: {
                    "company_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"credit_limit"?: number | null,"currency_code"?: string,"default_purchase_withholding_code_id"?: string | null,"default_sales_withholding_code_id"?: string | null,"display_name"?: string,"email"?: string | null,"entity_type"?: string,"id"?: string,"is_active"?: boolean,"is_customer"?: boolean,"is_vendor"?: boolean,"is_withholding_agent"?: boolean,"notes"?: string | null,"organization_id"?: string,"payment_terms_id"?: string | null,"phone"?: string | null,"send_reminders"?: boolean,"tin"?: string | null,"tin_branch_code"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_status"?: string,"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "contacts_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "contacts_default_sales_withholding_code_id_organization_id_fkey"
      columns: ["default_sales_withholding_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "contacts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contacts_payment_terms_id_organization_id_fkey"
      columns: ["payment_terms_id","organization_id"]
isOneToOne: false
      referencedRelation: "payment_terms"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "contacts_purchase_withholding_fk"
      columns: ["default_purchase_withholding_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"cost_layer_consumptions": {
                  Row: {
                    "cost": number,"cost_layer_id": string,"id": string,"movement_id": string,"organization_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cost": number,"cost_layer_id": string,"id"?: string,"movement_id": string,"organization_id": string,"quantity": number
                  }
                  Update: {
                    "cost"?: number,"cost_layer_id"?: string,"id"?: string,"movement_id"?: string,"organization_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cost_layer_consumptions_cost_layer_id_organization_id_fkey"
      columns: ["cost_layer_id","organization_id"]
isOneToOne: false
      referencedRelation: "cost_layers"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "cost_layer_consumptions_movement_id_organization_id_fkey"
      columns: ["movement_id","organization_id"]
isOneToOne: false
      referencedRelation: "stock_movements"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"cost_layers": {
                  Row: {
                    "created_at": string,"id": string,"item_id": string,"layer_date": string,"movement_id": string,"organization_id": string,"quantity": number,"remaining": number,"unit_cost": number,"warehouse_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"item_id": string,"layer_date": string,"movement_id": string,"organization_id": string,"quantity": number,"remaining": number,"unit_cost": number,"warehouse_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"item_id"?: string,"layer_date"?: string,"movement_id"?: string,"organization_id"?: string,"quantity"?: number,"remaining"?: number,"unit_cost"?: number,"warehouse_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cost_layers_item_id_organization_id_fkey"
      columns: ["item_id","organization_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "cost_layers_movement_id_organization_id_fkey"
      columns: ["movement_id","organization_id"]
isOneToOne: false
      referencedRelation: "stock_movements"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "cost_layers_warehouse_id_organization_id_fkey"
      columns: ["warehouse_id","organization_id"]
isOneToOne: false
      referencedRelation: "warehouses"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"currencies": {
                  Row: {
                    "code": string,"minor_units": number,"name": string,"symbol": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"minor_units": number,"name": string,"symbol": string
                  }
                  Update: {
                    "code"?: string,"minor_units"?: number,"name"?: string,"symbol"?: string
                  }
                  Relationships: [
                    
                  ]
                },"customer_portal_links": {
                  Row: {
                    "contact_id": string,"created_at": string,"created_by": string | null,"id": string,"last_viewed_at": string | null,"organization_id": string,"revoked_at": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_viewed_at"?: string | null,"organization_id": string,"revoked_at"?: string | null,"token_hash": string
                  }
                  Update: {
                    "contact_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_viewed_at"?: string | null,"organization_id"?: string,"revoked_at"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_portal_links_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "customer_portal_links_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"document_lines": {
                  Row: {
                    "account_id": string | null,"branch_id": string | null,"credit": number,"debit": number,"description": string | null,"discount_rate": number,"document_id": string,"gross_amount": number,"id": string,"item_id": string | null,"line_amount": number,"line_no": number,"machine_id": string | null,"net_amount": number,"organization_id": string,"process_id": string | null,"quantity": number | null,"stock_direction": string | null,"tax_amount": number,"tax_code_id": string | null,"tax_rate": number,"to_warehouse_id": string | null,"unit_price": number | null,"vat_treatment": Database["public"]['Enums']["vat_treatment"] | null,"warehouse_id": string | null,"withholding_amount": number,"withholding_base": number,"withholding_code_id": string | null,"withholding_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"branch_id"?: string | null,"credit"?: number,"debit"?: number,"description"?: string | null,"discount_rate"?: number,"document_id": string,"gross_amount"?: number,"id"?: string,"item_id"?: string | null,"line_amount"?: number,"line_no": number,"machine_id"?: string | null,"net_amount"?: number,"organization_id": string,"process_id"?: string | null,"quantity"?: number | null,"stock_direction"?: string | null,"tax_amount"?: number,"tax_code_id"?: string | null,"tax_rate"?: number,"to_warehouse_id"?: string | null,"unit_price"?: number | null,"vat_treatment"?: Database["public"]['Enums']["vat_treatment"] | null,"warehouse_id"?: string | null,"withholding_amount"?: number,"withholding_base"?: number,"withholding_code_id"?: string | null,"withholding_rate"?: number
                  }
                  Update: {
                    "account_id"?: string | null,"branch_id"?: string | null,"credit"?: number,"debit"?: number,"description"?: string | null,"discount_rate"?: number,"document_id"?: string,"gross_amount"?: number,"id"?: string,"item_id"?: string | null,"line_amount"?: number,"line_no"?: number,"machine_id"?: string | null,"net_amount"?: number,"organization_id"?: string,"process_id"?: string | null,"quantity"?: number | null,"stock_direction"?: string | null,"tax_amount"?: number,"tax_code_id"?: string | null,"tax_rate"?: number,"to_warehouse_id"?: string | null,"unit_price"?: number | null,"vat_treatment"?: Database["public"]['Enums']["vat_treatment"] | null,"warehouse_id"?: string | null,"withholding_amount"?: number,"withholding_base"?: number,"withholding_code_id"?: string | null,"withholding_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_lines_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "document_lines_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_branch_id_organization_id_fkey"
      columns: ["branch_id","organization_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_item_fk"
      columns: ["item_id","organization_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_machine_fk"
      columns: ["machine_id","organization_id"]
isOneToOne: false
      referencedRelation: "fleet_assets"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_process_fk"
      columns: ["process_id","organization_id"]
isOneToOne: false
      referencedRelation: "processes"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_tax_code_id_organization_id_fkey"
      columns: ["tax_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_to_warehouse_fk"
      columns: ["to_warehouse_id","organization_id"]
isOneToOne: false
      referencedRelation: "warehouses"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_warehouse_fk"
      columns: ["warehouse_id","organization_id"]
isOneToOne: false
      referencedRelation: "warehouses"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_lines_withholding_fk"
      columns: ["withholding_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"document_relations": {
                  Row: {
                    "created_at": string,"from_document_id": string,"id": string,"organization_id": string,"relation": string,"to_document_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_document_id": string,"id"?: string,"organization_id": string,"relation": string,"to_document_id": string
                  }
                  Update: {
                    "created_at"?: string,"from_document_id"?: string,"id"?: string,"organization_id"?: string,"relation"?: string,"to_document_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_relations_from_document_id_organization_id_fkey"
      columns: ["from_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_relations_to_document_id_organization_id_fkey"
      columns: ["to_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"document_sequences": {
                  Row: {
                    "branch_id": string | null,"document_type": Database["public"]['Enums']["document_type"],"id": string,"next_value": number,"organization_id": string,"padding": number,"prefix": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"document_type": Database["public"]['Enums']["document_type"],"id"?: string,"next_value"?: number,"organization_id": string,"padding"?: number,"prefix": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "branch_id"?: string | null,"document_type"?: Database["public"]['Enums']["document_type"],"id"?: string,"next_value"?: number,"organization_id"?: string,"padding"?: number,"prefix"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_sequences_branch_id_organization_id_fkey"
      columns: ["branch_id","organization_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "document_sequences_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"document_type_defaults": {
                  Row: {
                    "document_type": Database["public"]['Enums']["document_type"],"label": string,"padding": number,"prefix": string
                  }
                  ComputedFields: never
                  Insert: {
                    "document_type": Database["public"]['Enums']["document_type"],"label": string,"padding"?: number,"prefix": string
                  }
                  Update: {
                    "document_type"?: Database["public"]['Enums']["document_type"],"label"?: string,"padding"?: number,"prefix"?: string
                  }
                  Relationships: [
                    
                  ]
                },"document_wording_templates": {
                  Row: {
                    "content": string,"country_code": string,"document_type": Database["public"]['Enums']["document_type"],"id": string,"placement": string,"registration_type": Database["public"]['Enums']["registration_type"],"valid_during": unknown
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"country_code": string,"document_type": Database["public"]['Enums']["document_type"],"id"?: string,"placement": string,"registration_type": Database["public"]['Enums']["registration_type"],"valid_during"?: unknown
                  }
                  Update: {
                    "content"?: string,"country_code"?: string,"document_type"?: Database["public"]['Enums']["document_type"],"id"?: string,"placement"?: string,"registration_type"?: Database["public"]['Enums']["registration_type"],"valid_during"?: unknown
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_wording_templates_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "tax_jurisdictions"
      referencedColumns: ["country_code"]
    }
                  ]
                },"documents": {
                  Row: {
                    "approval_note": string | null,"approved_at": string | null,"approved_by": string | null,"balance_due": number,"bom_id": string | null,"branch_id": string | null,"cash_account_id": string | null,"contact_id": string | null,"contact_snapshot": Json | null,"created_at": string,"created_by": string | null,"currency_code": string,"current_entry_id": string | null,"discount_total": number,"document_date": string,"document_type": Database["public"]['Enums']["document_type"],"due_date": string | null,"exchange_rate": number,"expiry_date": string | null,"id": string,"is_opening": boolean,"notes": string | null,"number": string | null,"organization_id": string,"payment_method": string | null,"payment_terms_id": string | null,"percentage_tax_total": number,"pos_change": number | null,"pos_session_id": string | null,"pos_tendered": number | null,"posted_at": string | null,"posted_by": string | null,"prices_include_tax": boolean,"recurring_schedule_id": string | null,"reference": string | null,"sent_at": string | null,"status": Database["public"]['Enums']["document_status"],"submitted_at": string | null,"submitted_by": string | null,"subtotal": number,"tax_profile_id": string | null,"tax_total": number,"terms_text": string | null,"total": number,"transfer_account_id": string | null,"updated_at": string,"updated_by": string | null,"vat_exempt_amount": number,"vatable_amount": number,"vehicle_id": string | null,"void_reason": string | null,"voided_at": string | null,"voided_by": string | null,"withholding_on_payment": boolean,"withholding_total": number,"zero_rated_amount": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_note"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"balance_due"?: number,"bom_id"?: string | null,"branch_id"?: string | null,"cash_account_id"?: string | null,"contact_id"?: string | null,"contact_snapshot"?: Json | null,"created_at"?: string,"created_by"?: string | null,"currency_code": string,"current_entry_id"?: string | null,"discount_total"?: number,"document_date": string,"document_type": Database["public"]['Enums']["document_type"],"due_date"?: string | null,"exchange_rate"?: number,"expiry_date"?: string | null,"id"?: string,"is_opening"?: boolean,"notes"?: string | null,"number"?: string | null,"organization_id": string,"payment_method"?: string | null,"payment_terms_id"?: string | null,"percentage_tax_total"?: number,"pos_change"?: number | null,"pos_session_id"?: string | null,"pos_tendered"?: number | null,"posted_at"?: string | null,"posted_by"?: string | null,"prices_include_tax"?: boolean,"recurring_schedule_id"?: string | null,"reference"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["document_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"subtotal"?: number,"tax_profile_id"?: string | null,"tax_total"?: number,"terms_text"?: string | null,"total"?: number,"transfer_account_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_exempt_amount"?: number,"vatable_amount"?: number,"vehicle_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"withholding_on_payment"?: boolean,"withholding_total"?: number,"zero_rated_amount"?: number
                  }
                  Update: {
                    "approval_note"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"balance_due"?: number,"bom_id"?: string | null,"branch_id"?: string | null,"cash_account_id"?: string | null,"contact_id"?: string | null,"contact_snapshot"?: Json | null,"created_at"?: string,"created_by"?: string | null,"currency_code"?: string,"current_entry_id"?: string | null,"discount_total"?: number,"document_date"?: string,"document_type"?: Database["public"]['Enums']["document_type"],"due_date"?: string | null,"exchange_rate"?: number,"expiry_date"?: string | null,"id"?: string,"is_opening"?: boolean,"notes"?: string | null,"number"?: string | null,"organization_id"?: string,"payment_method"?: string | null,"payment_terms_id"?: string | null,"percentage_tax_total"?: number,"pos_change"?: number | null,"pos_session_id"?: string | null,"pos_tendered"?: number | null,"posted_at"?: string | null,"posted_by"?: string | null,"prices_include_tax"?: boolean,"recurring_schedule_id"?: string | null,"reference"?: string | null,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["document_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"subtotal"?: number,"tax_profile_id"?: string | null,"tax_total"?: number,"terms_text"?: string | null,"total"?: number,"transfer_account_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_exempt_amount"?: number,"vatable_amount"?: number,"vehicle_id"?: string | null,"void_reason"?: string | null,"voided_at"?: string | null,"voided_by"?: string | null,"withholding_on_payment"?: boolean,"withholding_total"?: number,"zero_rated_amount"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_bom_fk"
      columns: ["bom_id","organization_id"]
isOneToOne: false
      referencedRelation: "boms"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_branch_id_organization_id_fkey"
      columns: ["branch_id","organization_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_cash_account_fk"
      columns: ["cash_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "documents_cash_account_fk"
      columns: ["cash_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_contact_fk"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "documents_current_entry_fk"
      columns: ["current_entry_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_payment_terms_fk"
      columns: ["payment_terms_id","organization_id"]
isOneToOne: false
      referencedRelation: "payment_terms"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_pos_session_fk"
      columns: ["pos_session_id","organization_id"]
isOneToOne: false
      referencedRelation: "pos_sessions"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_recurring_schedule_fk"
      columns: ["recurring_schedule_id","organization_id"]
isOneToOne: false
      referencedRelation: "recurring_schedules"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_tax_profile_id_organization_id_fkey"
      columns: ["tax_profile_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_profiles"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_transfer_account_fk"
      columns: ["transfer_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "documents_transfer_account_fk"
      columns: ["transfer_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "documents_vehicle_fk"
      columns: ["vehicle_id","organization_id"]
isOneToOne: false
      referencedRelation: "fleet_assets"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"email_messages": {
                  Row: {
                    "created_at": string,"document_id": string | null,"error": string | null,"id": string,"organization_id": string,"provider": string,"provider_message_id": string | null,"sent_by": string | null,"status": string,"subject": string,"to_addresses": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"document_id"?: string | null,"error"?: string | null,"id"?: string,"organization_id": string,"provider": string,"provider_message_id"?: string | null,"sent_by"?: string | null,"status": string,"subject": string,"to_addresses": (string)[]
                  }
                  Update: {
                    "created_at"?: string,"document_id"?: string | null,"error"?: string | null,"id"?: string,"organization_id"?: string,"provider"?: string,"provider_message_id"?: string | null,"sent_by"?: string | null,"status"?: string,"subject"?: string,"to_addresses"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_messages_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "email_messages_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"email_outbox": {
                  Row: {
                    "attempts": number,"created_at": string,"document_id": string,"error": string | null,"id": string,"kind": string,"last_attempt_at": string | null,"organization_id": string,"status": string,"to_addresses": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"document_id": string,"error"?: string | null,"id"?: string,"kind": string,"last_attempt_at"?: string | null,"organization_id": string,"status"?: string,"to_addresses": (string)[]
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"document_id"?: string,"error"?: string | null,"id"?: string,"kind"?: string,"last_attempt_at"?: string | null,"organization_id"?: string,"status"?: string,"to_addresses"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_outbox_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "email_outbox_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"exchange_rates": {
                  Row: {
                    "created_at": string,"created_by": string | null,"currency_code": string,"id": string,"organization_id": string,"rate": number,"rate_date": string,"source": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"currency_code": string,"id"?: string,"organization_id": string,"rate": number,"rate_date": string,"source"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"currency_code"?: string,"id"?: string,"organization_id"?: string,"rate"?: number,"rate_date"?: string,"source"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "exchange_rates_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "exchange_rates_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"fleet_assets": {
                  Row: {
                    "capacity": string | null,"created_at": string,"created_by": string | null,"driver_name": string | null,"hourly_rate": number | null,"id": string,"kind": Database["public"]['Enums']["fleet_kind"],"name": string,"notes": string | null,"organization_id": string,"plate_number": string | null,"process_id": string | null,"status": Database["public"]['Enums']["fleet_status"],"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity"?: string | null,"created_at"?: string,"created_by"?: string | null,"driver_name"?: string | null,"hourly_rate"?: number | null,"id"?: string,"kind": Database["public"]['Enums']["fleet_kind"],"name": string,"notes"?: string | null,"organization_id": string,"plate_number"?: string | null,"process_id"?: string | null,"status"?: Database["public"]['Enums']["fleet_status"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "capacity"?: string | null,"created_at"?: string,"created_by"?: string | null,"driver_name"?: string | null,"hourly_rate"?: number | null,"id"?: string,"kind"?: Database["public"]['Enums']["fleet_kind"],"name"?: string,"notes"?: string | null,"organization_id"?: string,"plate_number"?: string | null,"process_id"?: string | null,"status"?: Database["public"]['Enums']["fleet_status"],"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fleet_assets_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fleet_assets_process_id_organization_id_fkey"
      columns: ["process_id","organization_id"]
isOneToOne: false
      referencedRelation: "processes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"item_processes": {
                  Row: {
                    "item_id": string,"organization_id": string,"process_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "item_id": string,"organization_id": string,"process_id": string
                  }
                  Update: {
                    "item_id"?: string,"organization_id"?: string,"process_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_processes_item_id_organization_id_fkey"
      columns: ["item_id","organization_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "item_processes_process_id_organization_id_fkey"
      columns: ["process_id","organization_id"]
isOneToOne: false
      referencedRelation: "processes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"items": {
                  Row: {
                    "barcode": string | null,"can_make": boolean,"can_purchase": boolean,"can_sell": boolean,"cogs_account_id": string | null,"created_at": string,"created_by": string | null,"description": string | null,"id": string,"image_path": string | null,"inventory_account_id": string | null,"is_active": boolean,"item_type": Database["public"]['Enums']["item_type"],"name": string,"organization_id": string,"preferred_vendor_id": string | null,"purchase_account_id": string | null,"purchase_description": string | null,"purchase_price": number | null,"purchase_tax_code_id": string | null,"sales_account_id": string | null,"sales_price": number | null,"sales_tax_code_id": string | null,"show_in_pos": boolean,"sku": string | null,"unit": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "barcode"?: string | null,"can_make"?: boolean,"can_purchase"?: boolean,"can_sell"?: boolean,"cogs_account_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"image_path"?: string | null,"inventory_account_id"?: string | null,"is_active"?: boolean,"item_type"?: Database["public"]['Enums']["item_type"],"name": string,"organization_id": string,"preferred_vendor_id"?: string | null,"purchase_account_id"?: string | null,"purchase_description"?: string | null,"purchase_price"?: number | null,"purchase_tax_code_id"?: string | null,"sales_account_id"?: string | null,"sales_price"?: number | null,"sales_tax_code_id"?: string | null,"show_in_pos"?: boolean,"sku"?: string | null,"unit"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "barcode"?: string | null,"can_make"?: boolean,"can_purchase"?: boolean,"can_sell"?: boolean,"cogs_account_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"image_path"?: string | null,"inventory_account_id"?: string | null,"is_active"?: boolean,"item_type"?: Database["public"]['Enums']["item_type"],"name"?: string,"organization_id"?: string,"preferred_vendor_id"?: string | null,"purchase_account_id"?: string | null,"purchase_description"?: string | null,"purchase_price"?: number | null,"purchase_tax_code_id"?: string | null,"sales_account_id"?: string | null,"sales_price"?: number | null,"sales_tax_code_id"?: string | null,"show_in_pos"?: boolean,"sku"?: string | null,"unit"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_cogs_account_id_organization_id_fkey"
      columns: ["cogs_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "items_cogs_account_id_organization_id_fkey"
      columns: ["cogs_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "items_inventory_account_id_organization_id_fkey"
      columns: ["inventory_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "items_inventory_account_id_organization_id_fkey"
      columns: ["inventory_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "items_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "items_preferred_vendor_fk"
      columns: ["preferred_vendor_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "items_purchase_account_id_organization_id_fkey"
      columns: ["purchase_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "items_purchase_account_id_organization_id_fkey"
      columns: ["purchase_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "items_purchase_tax_code_id_organization_id_fkey"
      columns: ["purchase_tax_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "items_sales_account_id_organization_id_fkey"
      columns: ["sales_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "items_sales_account_id_organization_id_fkey"
      columns: ["sales_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "items_sales_tax_code_id_organization_id_fkey"
      columns: ["sales_tax_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"journal_entries": {
                  Row: {
                    "currency_code": string,"document_id": string,"entry_date": string,"entry_kind": Database["public"]['Enums']["entry_kind"],"exchange_rate": number,"id": string,"memo": string | null,"organization_id": string,"posted_at": string,"posted_by": string | null,"reversed_by_entry_id": string | null,"reverses_entry_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "currency_code": string,"document_id": string,"entry_date": string,"entry_kind"?: Database["public"]['Enums']["entry_kind"],"exchange_rate"?: number,"id"?: string,"memo"?: string | null,"organization_id": string,"posted_at"?: string,"posted_by"?: string | null,"reversed_by_entry_id"?: string | null,"reverses_entry_id"?: string | null
                  }
                  Update: {
                    "currency_code"?: string,"document_id"?: string,"entry_date"?: string,"entry_kind"?: Database["public"]['Enums']["entry_kind"],"exchange_rate"?: number,"id"?: string,"memo"?: string | null,"organization_id"?: string,"posted_at"?: string,"posted_by"?: string | null,"reversed_by_entry_id"?: string | null,"reverses_entry_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_entries_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "journal_entries_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_entries_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journal_entries_reversed_by_entry_id_organization_id_fkey"
      columns: ["reversed_by_entry_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_entries_reverses_entry_id_organization_id_fkey"
      columns: ["reverses_entry_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"journal_lines": {
                  Row: {
                    "account_id": string,"branch_id": string | null,"contact_id": string | null,"credit": number,"debit": number,"description": string | null,"document_line_id": string | null,"fc_credit": number,"fc_debit": number,"id": string,"journal_entry_id": string,"line_no": number,"open_item_document_id": string | null,"organization_id": string,"tax_code_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"branch_id"?: string | null,"contact_id"?: string | null,"credit"?: number,"debit"?: number,"description"?: string | null,"document_line_id"?: string | null,"fc_credit"?: number,"fc_debit"?: number,"id"?: string,"journal_entry_id": string,"line_no": number,"open_item_document_id"?: string | null,"organization_id": string,"tax_code_id"?: string | null
                  }
                  Update: {
                    "account_id"?: string,"branch_id"?: string | null,"contact_id"?: string | null,"credit"?: number,"debit"?: number,"description"?: string | null,"document_line_id"?: string | null,"fc_credit"?: number,"fc_debit"?: number,"id"?: string,"journal_entry_id"?: string,"line_no"?: number,"open_item_document_id"?: string | null,"organization_id"?: string,"tax_code_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "journal_lines_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "journal_lines_account_id_organization_id_fkey"
      columns: ["account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_lines_branch_id_organization_id_fkey"
      columns: ["branch_id","organization_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_lines_contact_fk"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_lines_document_line_id_organization_id_fkey"
      columns: ["document_line_id","organization_id"]
isOneToOne: false
      referencedRelation: "document_lines"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_lines_journal_entry_id_organization_id_fkey"
      columns: ["journal_entry_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_lines_open_item_fk"
      columns: ["open_item_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "journal_lines_tax_code_id_organization_id_fkey"
      columns: ["tax_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"organization_invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string,"organization_id": string,"revoked_at": string | null,"role_id": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string,"organization_id": string,"revoked_at"?: string | null,"role_id": string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string,"organization_id"?: string,"revoked_at"?: string | null,"role_id"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_invitations_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organization_invitations_role_id_organization_id_fkey"
      columns: ["role_id","organization_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"organization_members": {
                  Row: {
                    "id": string,"joined_at": string,"organization_id": string,"role_id": string,"status": Database["public"]['Enums']["member_status"],"updated_at": string,"updated_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"joined_at"?: string,"organization_id": string,"role_id": string,"status"?: Database["public"]['Enums']["member_status"],"updated_at"?: string,"updated_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "id"?: string,"joined_at"?: string,"organization_id"?: string,"role_id"?: string,"status"?: Database["public"]['Enums']["member_status"],"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_members_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "organization_members_role_id_organization_id_fkey"
      columns: ["role_id","organization_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"organization_settings": {
                  Row: {
                    "allow_negative_stock": boolean,"approvals": NonNullable<Json>,"costing_method": string,"ewt_recognition": string,"invoice_template": NonNullable<Json>,"organization_id": string,"payment_reminders": NonNullable<Json>,"prices_include_tax_default": boolean,"rounding_mode": string,"updated_at": string,"updated_by": string | null,"withholding_enabled": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_negative_stock"?: boolean,"approvals"?: NonNullable<Json>,"costing_method"?: string,"ewt_recognition"?: string,"invoice_template"?: NonNullable<Json>,"organization_id": string,"payment_reminders"?: NonNullable<Json>,"prices_include_tax_default"?: boolean,"rounding_mode"?: string,"updated_at"?: string,"updated_by"?: string | null,"withholding_enabled"?: boolean
                  }
                  Update: {
                    "allow_negative_stock"?: boolean,"approvals"?: NonNullable<Json>,"costing_method"?: string,"ewt_recognition"?: string,"invoice_template"?: NonNullable<Json>,"organization_id"?: string,"payment_reminders"?: NonNullable<Json>,"prices_include_tax_default"?: boolean,"rounding_mode"?: string,"updated_at"?: string,"updated_by"?: string | null,"withholding_enabled"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "organization_settings_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "base_currency": string,"books_start_date": string,"country_code": string,"created_at": string,"created_by": string | null,"fiscal_year_start_month": number,"id": string,"lock_date": string | null,"logo_path": string | null,"name": string,"slug": string,"timezone": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "base_currency"?: string,"books_start_date": string,"country_code"?: string,"created_at"?: string,"created_by"?: string | null,"fiscal_year_start_month"?: number,"id"?: string,"lock_date"?: string | null,"logo_path"?: string | null,"name": string,"slug": string,"timezone"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "base_currency"?: string,"books_start_date"?: string,"country_code"?: string,"created_at"?: string,"created_by"?: string | null,"fiscal_year_start_month"?: number,"id"?: string,"lock_date"?: string | null,"logo_path"?: string | null,"name"?: string,"slug"?: string,"timezone"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "organizations_base_currency_fkey"
      columns: ["base_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "organizations_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "tax_jurisdictions"
      referencedColumns: ["country_code"]
    }
                  ]
                },"payment_methods": {
                  Row: {
                    "account_name": string | null,"account_number": string | null,"created_at": string,"created_by": string | null,"deposit_account_id": string,"id": string,"instructions": string | null,"is_active": boolean,"kind": string,"name": string,"organization_id": string,"qr_path": string | null,"sort_order": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_name"?: string | null,"account_number"?: string | null,"created_at"?: string,"created_by"?: string | null,"deposit_account_id": string,"id"?: string,"instructions"?: string | null,"is_active"?: boolean,"kind": string,"name": string,"organization_id": string,"qr_path"?: string | null,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "account_name"?: string | null,"account_number"?: string | null,"created_at"?: string,"created_by"?: string | null,"deposit_account_id"?: string,"id"?: string,"instructions"?: string | null,"is_active"?: boolean,"kind"?: string,"name"?: string,"organization_id"?: string,"qr_path"?: string | null,"sort_order"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_methods_deposit_account_id_organization_id_fkey"
      columns: ["deposit_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "payment_methods_deposit_account_id_organization_id_fkey"
      columns: ["deposit_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "payment_methods_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"payment_reminders": {
                  Row: {
                    "document_id": string,"id": string,"offset_days": number,"organization_id": string,"outbox_id": string | null,"queued_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "document_id": string,"id"?: string,"offset_days": number,"organization_id": string,"outbox_id"?: string | null,"queued_at"?: string
                  }
                  Update: {
                    "document_id"?: string,"id"?: string,"offset_days"?: number,"organization_id"?: string,"outbox_id"?: string | null,"queued_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_reminders_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"payment_reports": {
                  Row: {
                    "amount": number,"contact_id": string,"created_at": string,"currency_code": string,"decline_reason": string | null,"document_id": string,"id": string,"note": string | null,"organization_id": string,"paid_on": string,"payment_document_id": string | null,"payment_method_id": string | null,"proof_path": string | null,"reference": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"contact_id": string,"created_at"?: string,"currency_code": string,"decline_reason"?: string | null,"document_id": string,"id"?: string,"note"?: string | null,"organization_id": string,"paid_on": string,"payment_document_id"?: string | null,"payment_method_id"?: string | null,"proof_path"?: string | null,"reference"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string
                  }
                  Update: {
                    "amount"?: number,"contact_id"?: string,"created_at"?: string,"currency_code"?: string,"decline_reason"?: string | null,"document_id"?: string,"id"?: string,"note"?: string | null,"organization_id"?: string,"paid_on"?: string,"payment_document_id"?: string | null,"payment_method_id"?: string | null,"proof_path"?: string | null,"reference"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_reports_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "payment_reports_currency_code_fkey"
      columns: ["currency_code"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "payment_reports_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "payment_reports_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_reports_payment_document_id_organization_id_fkey"
      columns: ["payment_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "payment_reports_payment_method_id_organization_id_fkey"
      columns: ["payment_method_id","organization_id"]
isOneToOne: false
      referencedRelation: "payment_methods"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"payment_terms": {
                  Row: {
                    "created_at": string,"days": number,"id": string,"is_active": boolean,"is_default": boolean,"kind": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"days"?: number,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"kind": string,"name": string,"organization_id": string
                  }
                  Update: {
                    "created_at"?: string,"days"?: number,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"kind"?: string,"name"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_terms_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"permissions": {
                  Row: {
                    "description": string,"key": string,"module": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"key": string,"module": string
                  }
                  Update: {
                    "description"?: string,"key"?: string,"module"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pos_registers": {
                  Row: {
                    "card_account_id": string | null,"cash_account_id": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"organization_id": string,"receipt_footer": string | null,"updated_at": string,"updated_by": string | null,"warehouse_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_account_id"?: string | null,"cash_account_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"organization_id": string,"receipt_footer"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"warehouse_id": string
                  }
                  Update: {
                    "card_account_id"?: string | null,"cash_account_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"organization_id"?: string,"receipt_footer"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"warehouse_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pos_registers_card_account_id_organization_id_fkey"
      columns: ["card_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "pos_registers_card_account_id_organization_id_fkey"
      columns: ["card_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "pos_registers_cash_account_id_organization_id_fkey"
      columns: ["cash_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "pos_registers_cash_account_id_organization_id_fkey"
      columns: ["cash_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "pos_registers_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pos_registers_warehouse_id_organization_id_fkey"
      columns: ["warehouse_id","organization_id"]
isOneToOne: false
      referencedRelation: "warehouses"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"pos_sessions": {
                  Row: {
                    "closed_at": string | null,"closed_by": string | null,"closing_notes": string | null,"counted_cash": number | null,"difference": number | null,"expected_cash": number | null,"id": string,"opened_at": string,"opened_by": string,"opening_float": number,"organization_id": string,"over_short_document_id": string | null,"register_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"closed_by"?: string | null,"closing_notes"?: string | null,"counted_cash"?: number | null,"difference"?: number | null,"expected_cash"?: number | null,"id"?: string,"opened_at"?: string,"opened_by"?: string,"opening_float"?: number,"organization_id": string,"over_short_document_id"?: string | null,"register_id": string,"status"?: string
                  }
                  Update: {
                    "closed_at"?: string | null,"closed_by"?: string | null,"closing_notes"?: string | null,"counted_cash"?: number | null,"difference"?: number | null,"expected_cash"?: number | null,"id"?: string,"opened_at"?: string,"opened_by"?: string,"opening_float"?: number,"organization_id"?: string,"over_short_document_id"?: string | null,"register_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pos_sessions_over_short_document_id_organization_id_fkey"
      columns: ["over_short_document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "pos_sessions_register_id_organization_id_fkey"
      columns: ["register_id","organization_id"]
isOneToOne: false
      referencedRelation: "pos_registers"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"processes": {
                  Row: {
                    "cost_basis": Database["public"]['Enums']["process_cost_basis"],"created_at": string,"created_by": string | null,"description": string | null,"id": string,"is_active": boolean,"name": string,"organization_id": string,"rate": number,"unit": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_basis"?: Database["public"]['Enums']["process_cost_basis"],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"organization_id": string,"rate"?: number,"unit"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "cost_basis"?: Database["public"]['Enums']["process_cost_basis"],"created_at"?: string,"created_by"?: string | null,"description"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"organization_id"?: string,"rate"?: number,"unit"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "processes_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"email": string,"full_name": string | null,"id": string,"last_organization_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"email": string,"full_name"?: string | null,"id": string,"last_organization_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string | null,"id"?: string,"last_organization_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_last_organization_fk"
      columns: ["last_organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"recurring_schedules": {
                  Row: {
                    "auto_post": boolean,"auto_send": boolean,"contact_id": string | null,"created_at": string,"created_by": string | null,"document_type": Database["public"]['Enums']["document_type"],"end_date": string | null,"frequency": string,"id": string,"interval_count": number,"last_document_date": string | null,"last_error": string | null,"last_run_at": string | null,"max_occurrences": number | null,"name": string,"next_index": number,"next_run_date": string | null,"occurrences": number,"organization_id": string,"run_as": string,"start_date": string,"status": string,"template": NonNullable<Json>,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_post"?: boolean,"auto_send"?: boolean,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"document_type": Database["public"]['Enums']["document_type"],"end_date"?: string | null,"frequency": string,"id"?: string,"interval_count"?: number,"last_document_date"?: string | null,"last_error"?: string | null,"last_run_at"?: string | null,"max_occurrences"?: number | null,"name": string,"next_index"?: number,"next_run_date"?: string | null,"occurrences"?: number,"organization_id": string,"run_as"?: string,"start_date": string,"status"?: string,"template": NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "auto_post"?: boolean,"auto_send"?: boolean,"contact_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"document_type"?: Database["public"]['Enums']["document_type"],"end_date"?: string | null,"frequency"?: string,"id"?: string,"interval_count"?: number,"last_document_date"?: string | null,"last_error"?: string | null,"last_run_at"?: string | null,"max_occurrences"?: number | null,"name"?: string,"next_index"?: number,"next_run_date"?: string | null,"occurrences"?: number,"organization_id"?: string,"run_as"?: string,"start_date"?: string,"status"?: string,"template"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_schedules_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "recurring_schedules_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"role_permissions": {
                  Row: {
                    "organization_id": string,"permission_key": string,"role_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "organization_id": string,"permission_key": string,"role_id": string
                  }
                  Update: {
                    "organization_id"?: string,"permission_key"?: string,"role_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "role_permissions_role_id_organization_id_fkey"
      columns: ["role_id","organization_id"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"roles": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"name": string,"organization_id": string,"system_key": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"name": string,"organization_id": string,"system_key"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"name"?: string,"organization_id"?: string,"system_key"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "roles_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"standard_units": {
                  Row: {
                    "category": string,"code": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"code": string,"name": string,"sort_order": number
                  }
                  Update: {
                    "category"?: string,"code"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"stock_movements": {
                  Row: {
                    "created_at": string,"created_by": string | null,"document_id": string,"document_line_id": string | null,"id": string,"item_id": string,"journal_entry_id": string,"kind": string,"movement_date": string,"organization_id": string,"quantity": number,"reverses_movement_id": string | null,"total_cost": number,"warehouse_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"document_id": string,"document_line_id"?: string | null,"id"?: string,"item_id": string,"journal_entry_id": string,"kind": string,"movement_date": string,"organization_id": string,"quantity": number,"reverses_movement_id"?: string | null,"total_cost": number,"warehouse_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"document_id"?: string,"document_line_id"?: string | null,"id"?: string,"item_id"?: string,"journal_entry_id"?: string,"kind"?: string,"movement_date"?: string,"organization_id"?: string,"quantity"?: number,"reverses_movement_id"?: string | null,"total_cost"?: number,"warehouse_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_document_id_organization_id_fkey"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "stock_movements_document_line_id_fkey"
      columns: ["document_line_id"]
isOneToOne: false
      referencedRelation: "document_lines"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_item_id_organization_id_fkey"
      columns: ["item_id","organization_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "stock_movements_journal_entry_id_organization_id_fkey"
      columns: ["journal_entry_id","organization_id"]
isOneToOne: false
      referencedRelation: "journal_entries"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "stock_movements_reverses_movement_id_organization_id_fkey"
      columns: ["reverses_movement_id","organization_id"]
isOneToOne: false
      referencedRelation: "stock_movements"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "stock_movements_warehouse_id_organization_id_fkey"
      columns: ["warehouse_id","organization_id"]
isOneToOne: false
      referencedRelation: "warehouses"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"system_role_permissions": {
                  Row: {
                    "permission_key": string,"system_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "permission_key": string,"system_key": string
                  }
                  Update: {
                    "permission_key"?: string,"system_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "system_role_permissions_permission_key_fkey"
      columns: ["permission_key"]
isOneToOne: false
      referencedRelation: "permissions"
      referencedColumns: ["key"]
    }
                  ]
                },"tax_code_templates": {
                  Row: {
                    "atc_code": string | null,"code": string,"country_code": string,"description": string,"direction": string,"id": string,"kind": Database["public"]['Enums']["tax_kind"],"payee_type": string | null,"purchase_account_key": string | null,"rate": number,"sales_account_key": string | null,"valid_during": unknown,"vat_treatment": Database["public"]['Enums']["vat_treatment"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "atc_code"?: string | null,"code": string,"country_code": string,"description": string,"direction": string,"id"?: string,"kind": Database["public"]['Enums']["tax_kind"],"payee_type"?: string | null,"purchase_account_key"?: string | null,"rate": number,"sales_account_key"?: string | null,"valid_during"?: unknown,"vat_treatment"?: Database["public"]['Enums']["vat_treatment"] | null
                  }
                  Update: {
                    "atc_code"?: string | null,"code"?: string,"country_code"?: string,"description"?: string,"direction"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["tax_kind"],"payee_type"?: string | null,"purchase_account_key"?: string | null,"rate"?: number,"sales_account_key"?: string | null,"valid_during"?: unknown,"vat_treatment"?: Database["public"]['Enums']["vat_treatment"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_code_templates_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "tax_jurisdictions"
      referencedColumns: ["country_code"]
    }
                  ]
                },"tax_codes": {
                  Row: {
                    "atc_code": string | null,"code": string,"created_at": string,"description": string,"direction": string,"id": string,"is_active": boolean,"kind": Database["public"]['Enums']["tax_kind"],"organization_id": string,"payee_type": string | null,"purchase_account_id": string | null,"rate": number,"sales_account_id": string | null,"template_id": string | null,"updated_at": string,"updated_by": string | null,"vat_treatment": Database["public"]['Enums']["vat_treatment"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "atc_code"?: string | null,"code": string,"created_at"?: string,"description": string,"direction": string,"id"?: string,"is_active"?: boolean,"kind": Database["public"]['Enums']["tax_kind"],"organization_id": string,"payee_type"?: string | null,"purchase_account_id"?: string | null,"rate": number,"sales_account_id"?: string | null,"template_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_treatment"?: Database["public"]['Enums']["vat_treatment"] | null
                  }
                  Update: {
                    "atc_code"?: string | null,"code"?: string,"created_at"?: string,"description"?: string,"direction"?: string,"id"?: string,"is_active"?: boolean,"kind"?: Database["public"]['Enums']["tax_kind"],"organization_id"?: string,"payee_type"?: string | null,"purchase_account_id"?: string | null,"rate"?: number,"sales_account_id"?: string | null,"template_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_treatment"?: Database["public"]['Enums']["vat_treatment"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_codes_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tax_codes_purchase_account_id_organization_id_fkey"
      columns: ["purchase_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "tax_codes_purchase_account_id_organization_id_fkey"
      columns: ["purchase_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "tax_codes_sales_account_id_organization_id_fkey"
      columns: ["sales_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "account_balances"
      referencedColumns: ["account_id","organization_id"]
    },{
      foreignKeyName: "tax_codes_sales_account_id_organization_id_fkey"
      columns: ["sales_account_id","organization_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "tax_codes_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "tax_code_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_jurisdictions": {
                  Row: {
                    "country_code": string,"default_currency": string,"default_timezone": string,"name": string,"rules": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "country_code": string,"default_currency": string,"default_timezone": string,"name": string,"rules"?: NonNullable<Json>
                  }
                  Update: {
                    "country_code"?: string,"default_currency"?: string,"default_timezone"?: string,"name"?: string,"rules"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_jurisdictions_default_currency_fkey"
      columns: ["default_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"tax_profiles": {
                  Row: {
                    "branch_code": string,"branch_id": string | null,"business_style": string | null,"cas_permit_no": string | null,"country_code": string,"created_at": string,"created_by": string | null,"effective_during": unknown,"id": string,"invoice_wording_overrides": NonNullable<Json>,"organization_id": string,"percentage_tax_basis": string,"percentage_tax_enabled": boolean,"percentage_tax_rate": number | null,"registered_address": NonNullable<Json>,"registered_name": string,"registration_type": Database["public"]['Enums']["registration_type"],"tin": string | null,"updated_at": string,"updated_by": string | null,"vat_rate": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_code"?: string,"branch_id"?: string | null,"business_style"?: string | null,"cas_permit_no"?: string | null,"country_code": string,"created_at"?: string,"created_by"?: string | null,"effective_during": unknown,"id"?: string,"invoice_wording_overrides"?: NonNullable<Json>,"organization_id": string,"percentage_tax_basis"?: string,"percentage_tax_enabled"?: boolean,"percentage_tax_rate"?: number | null,"registered_address"?: NonNullable<Json>,"registered_name": string,"registration_type": Database["public"]['Enums']["registration_type"],"tin"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_rate"?: number | null
                  }
                  Update: {
                    "branch_code"?: string,"branch_id"?: string | null,"business_style"?: string | null,"cas_permit_no"?: string | null,"country_code"?: string,"created_at"?: string,"created_by"?: string | null,"effective_during"?: unknown,"id"?: string,"invoice_wording_overrides"?: NonNullable<Json>,"organization_id"?: string,"percentage_tax_basis"?: string,"percentage_tax_enabled"?: boolean,"percentage_tax_rate"?: number | null,"registered_address"?: NonNullable<Json>,"registered_name"?: string,"registration_type"?: Database["public"]['Enums']["registration_type"],"tin"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"vat_rate"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_profiles_branch_id_organization_id_fkey"
      columns: ["branch_id","organization_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "tax_profiles_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "tax_jurisdictions"
      referencedColumns: ["country_code"]
    },{
      foreignKeyName: "tax_profiles_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"tax_report_definitions": {
                  Row: {
                    "columns": NonNullable<Json>,"country_code": string,"description": string,"form_code": string | null,"id": string,"key": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "columns"?: NonNullable<Json>,"country_code": string,"description": string,"form_code"?: string | null,"id"?: string,"key": string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "columns"?: NonNullable<Json>,"country_code"?: string,"description"?: string,"form_code"?: string | null,"id"?: string,"key"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "tax_report_definitions_country_code_fkey"
      columns: ["country_code"]
isOneToOne: false
      referencedRelation: "tax_jurisdictions"
      referencedColumns: ["country_code"]
    }
                  ]
                },"units_of_measure": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"id": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string,"organization_id": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "units_of_measure_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"warehouses": {
                  Row: {
                    "address": string | null,"code": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_default": boolean,"name": string,"organization_id": string,"parent_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"code": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name": string,"organization_id": string,"parent_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "address"?: string | null,"code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_default"?: boolean,"name"?: string,"organization_id"?: string,"parent_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "warehouses_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "warehouses_parent_id_organization_id_fkey"
      columns: ["parent_id","organization_id"]
isOneToOne: false
      referencedRelation: "warehouses"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"withholding_certificate_lines": {
                  Row: {
                    "allocation_id": string | null,"certificate_id": string,"document_id": string | null,"id": string,"income_payment": number,"organization_id": string,"tax_code_id": string,"tax_withheld": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_id"?: string | null,"certificate_id": string,"document_id"?: string | null,"id"?: string,"income_payment": number,"organization_id": string,"tax_code_id": string,"tax_withheld": number
                  }
                  Update: {
                    "allocation_id"?: string | null,"certificate_id"?: string,"document_id"?: string | null,"id"?: string,"income_payment"?: number,"organization_id"?: string,"tax_code_id"?: string,"tax_withheld"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "withholding_certificate_lines_allocation_id_organization_i_fkey"
      columns: ["allocation_id","organization_id"]
isOneToOne: false
      referencedRelation: "allocations"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "withholding_certificate_lines_certificate_id_organization__fkey"
      columns: ["certificate_id","organization_id"]
isOneToOne: false
      referencedRelation: "withholding_certificates"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "withholding_certificate_lines_document_fk"
      columns: ["document_id","organization_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "withholding_certificate_lines_tax_code_id_organization_id_fkey"
      columns: ["tax_code_id","organization_id"]
isOneToOne: false
      referencedRelation: "tax_codes"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"withholding_certificates": {
                  Row: {
                    "certificate_no": string | null,"contact_id": string,"created_at": string,"direction": string,"form_code": string,"id": string,"issued_date": string | null,"notes": string | null,"organization_id": string,"period_from": string,"period_to": string,"received_date": string | null,"status": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "certificate_no"?: string | null,"contact_id": string,"created_at"?: string,"direction"?: string,"form_code"?: string,"id"?: string,"issued_date"?: string | null,"notes"?: string | null,"organization_id": string,"period_from": string,"period_to": string,"received_date"?: string | null,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "certificate_no"?: string | null,"contact_id"?: string,"created_at"?: string,"direction"?: string,"form_code"?: string,"id"?: string,"issued_date"?: string | null,"notes"?: string | null,"organization_id"?: string,"period_from"?: string,"period_to"?: string,"received_date"?: string | null,"status"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "withholding_certificates_contact_id_organization_id_fkey"
      columns: ["contact_id","organization_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "withholding_certificates_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "account_balances": {
                  Row: {
                    "account_id": string,"balance": number | null,"organization_id": string,"total_credit": number | null,"total_debit": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "accounts_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: {
              "base_currency": string,
"books_start_date": string,
"country_code": string,
"created_at": string,
"created_by": string | null,
"fiscal_year_start_month": number,
"id": string,
"lock_date": string | null,
"logo_path": string | null,
"name": string,
"slug": string,
"timezone": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"account_balances_at":
{ Args: { "p_as_of": string,"p_organization_id": string }; Returns: {
              "account_id": string,"account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"balance": number,"code": string,"line_kind": string,"name": string,"parent_id": string
            }[]
                           },
"account_monthly_actuals":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"amount": number,"period_start": string
            }[]
                           },
"account_summary":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"closing_balance": number,"code": string,"credit": number,"debit": number,"name": string,"opening_balance": number
            }[]
                           },
"add_unit_of_measure":
{ Args: { "p_code": string,"p_name": string,"p_organization_id": string }; Returns: string
                           },
"ap_aging":
{ Args: { "p_as_of"?: string,"p_organization_id": string }; Returns: {
              "balance": number,"balance_fc": number,"bucket": string,"contact_id": string,"contact_name": string,"currency_code": string,"days_overdue": number,"document_date": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"due_date": string,"number": string,"reference": string,"total": number,"total_fc": number
            }[]
                           },
"apply_credit":
{ Args: { "p_allocations": Json,"p_date"?: string,"p_source_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"approve_document":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"ar_aging":
{ Args: { "p_as_of"?: string,"p_organization_id": string }; Returns: {
              "balance": number,"balance_fc": number,"bucket": string,"contact_id": string,"contact_name": string,"currency_code": string,"days_overdue": number,"document_date": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"due_date": string,"number": string,"total": number,"total_fc": number
            }[]
                           },
"bank_accounts_overview":
{ Args: { "p_organization_id": string }; Returns: {
              "account_id": string,"account_number_last4": string,"account_subtype": Database["public"]['Enums']["account_subtype"],"book_balance": number,"code": string,"institution": string,"is_active": boolean,"last_reconciled_balance": number,"last_reconciled_date": string,"last_statement_date": string,"name": string,"to_review": number
            }[]
                           },
"bank_match_candidates":
{ Args: { "p_bank_transaction_id": string }; Returns: {
              "amount": number,"contact_name": string,"days_apart": number,"description": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"entry_date": string,"exact": boolean,"journal_line_id": string,"number": string
            }[]
                           },
"bank_register":
{ Args: { "p_account_id": string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "contact_name": string,"credit": number,"debit": number,"description": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"entry_date": string,"entry_kind": Database["public"]['Enums']["entry_kind"],"is_matched": boolean,"is_reconciled": boolean,"journal_line_id": string,"number": string,"posted_at": string
            }[]
                           },
"budget_vs_actual":
{ Args: { "p_budget_id": string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"actual": number,"budget": number,"code": string,"name": string
            }[]
                           },
"calculate_tax_preview":
{ Args: { "p_input": Json }; Returns: Json
                           },
"cash_balance":
{ Args: { "p_as_of": string,"p_organization_id": string }; Returns: {
              "balance": number
            }[]
                           },
"cash_flow":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"amount": number,"code": string,"line_kind": string,"name": string,"section": string
            }[]
                           },
"categorize_bank_transaction":
{ Args: { "p_bank_transaction_id": string,"p_details": Json,"p_kind": string }; Returns: {
              "account_id": string,
"amount": number,
"created_at": string,
"dedupe_hash": string,
"description": string,
"document_id": string | null,
"id": string,
"import_id": string | null,
"organization_id": string,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"rule_id": string | null,
"status": string,
"txn_date": string
            }
                          SetofOptions: {
        from: "*"
        to: "bank_transactions"
        isOneToOne: true
        isSetofReturn: false
      } },
"change_tax_registration":
{ Args: { "p_effective_from": string,"p_organization_id": string,"p_percentage_tax_basis"?: string,"p_percentage_tax_enabled"?: boolean,"p_percentage_tax_rate"?: number,"p_registration_type": Database["public"]['Enums']["registration_type"],"p_vat_rate"?: number }; Returns: {
              "branch_code": string,
"branch_id": string | null,
"business_style": string | null,
"cas_permit_no": string | null,
"country_code": string,
"created_at": string,
"created_by": string | null,
"effective_during": unknown,
"id": string,
"invoice_wording_overrides": NonNullable<Json>,
"organization_id": string,
"percentage_tax_basis": string,
"percentage_tax_enabled": boolean,
"percentage_tax_rate": number | null,
"registered_address": NonNullable<Json>,
"registered_name": string,
"registration_type": Database["public"]['Enums']["registration_type"],
"tin": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_rate": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "tax_profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_outbox_emails":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,
"created_at": string,
"document_id": string,
"error": string | null,
"id": string,
"kind": string,
"last_attempt_at": string | null,
"organization_id": string,
"status": string,
"to_addresses": (string)[]
            }[]
                          SetofOptions: {
        from: "*"
        to: "email_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"close_pos_session":
{ Args: { "p_counted_cash": number,"p_notes"?: string,"p_session_id": string }; Returns: {
              "closed_at": string | null,
"closed_by": string | null,
"closing_notes": string | null,
"counted_cash": number | null,
"difference": number | null,
"expected_cash": number | null,
"id": string,
"opened_at": string,
"opened_by": string,
"opening_float": number,
"organization_id": string,
"over_short_document_id": string | null,
"register_id": string,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "pos_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"complete_outbox_email":
{ Args: { "p_error"?: string,"p_outbox_id": string,"p_provider": string,"p_provider_message_id"?: string,"p_status": string,"p_subject": string }; Returns: undefined
                           },
"complete_production_order":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"complete_reconciliation":
{ Args: { "p_reconciliation_id": string }; Returns: {
              "account_id": string,
"cleared_balance": number | null,
"completed_at": string | null,
"completed_by": string | null,
"created_at": string,
"created_by": string | null,
"id": string,
"opening_balance": number,
"organization_id": string,
"statement_end_date": string,
"statement_ending_balance": number,
"status": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "bank_reconciliations"
        isOneToOne: true
        isSetofReturn: false
      } },
"confirm_payment_report":
{ Args: { "p_header"?: Json,"p_report_id": string }; Returns: {
              "amount": number,
"contact_id": string,
"created_at": string,
"currency_code": string,
"decline_reason": string | null,
"document_id": string,
"id": string,
"note": string | null,
"organization_id": string,
"paid_on": string,
"payment_document_id": string | null,
"payment_method_id": string | null,
"proof_path": string | null,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "payment_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"convert_purchase_order_to_bill":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"convert_quote_to_invoice":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"convert_quote_to_sales_order":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"convert_sales_order_to_invoice":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_income_account":
{ Args: { "p_name": string,"p_organization_id": string,"p_parent_id": string }; Returns: {
              "account_subtype": Database["public"]['Enums']["account_subtype"],
"account_type": Database["public"]['Enums']["account_type"],
"allow_manual_posting": boolean,
"code": string,
"created_at": string,
"created_by": string | null,
"currency_code": string | null,
"description": string | null,
"id": string,
"is_active": boolean,
"name": string,
"organization_id": string,
"parent_id": string | null,
"system_key": string | null,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "accounts"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_invitation":
{ Args: { "p_email": string,"p_organization_id": string,"p_role_id": string }; Returns: string
                           },
"create_organization":
{ Args: { "p_base_currency"?: string,"p_books_start_date": string,"p_branch_code"?: string,"p_business_style"?: string,"p_country_code"?: string,"p_fiscal_year_start_month"?: number,"p_name": string,"p_percentage_tax_basis"?: string,"p_percentage_tax_enabled"?: boolean,"p_percentage_tax_rate"?: number,"p_prices_include_tax"?: boolean,"p_registered_address"?: Json,"p_registered_name": string,"p_registration_type": Database["public"]['Enums']["registration_type"],"p_slug": string,"p_timezone"?: string,"p_tin"?: string,"p_vat_rate"?: number,"p_withholding_enabled"?: boolean }; Returns: {
              "base_currency": string,
"books_start_date": string,
"country_code": string,
"created_at": string,
"created_by": string | null,
"fiscal_year_start_month": number,
"id": string,
"lock_date": string | null,
"logo_path": string | null,
"name": string,
"slug": string,
"timezone": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_portal_link":
{ Args: { "p_contact_id": string }; Returns: string
                           },
"customer_statement":
{ Args: { "p_contact_id": string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "credit": number,"debit": number,"description": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"entry_date": string,"is_opening": boolean,"number": string
            }[]
                           },
"dashboard_monthly":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "cash_in": number,"cash_out": number,"expense": number,"income": number,"month": string,"opening_balances": number
            }[]
                           },
"decline_payment_report":
{ Args: { "p_reason": string,"p_report_id": string }; Returns: {
              "amount": number,
"contact_id": string,
"created_at": string,
"currency_code": string,
"decline_reason": string | null,
"document_id": string,
"id": string,
"note": string | null,
"organization_id": string,
"paid_on": string,
"payment_document_id": string | null,
"payment_method_id": string | null,
"proof_path": string | null,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "payment_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"delete_bank_rule":
{ Args: { "p_rule_id": string }; Returns: undefined
                           },
"delete_budget":
{ Args: { "p_budget_id": string }; Returns: undefined
                           },
"delete_draft_document":
{ Args: { "p_document_id": string }; Returns: undefined
                           },
"delete_payment_method":
{ Args: { "p_method_id": string }; Returns: string
                           },
"delete_recurring_schedule":
{ Args: { "p_schedule_id": string }; Returns: undefined
                           },
"exchange_rate_on":
{ Args: { "p_currency": string,"p_date": string,"p_organization_id": string }; Returns: number
                           },
"exclude_bank_transaction":
{ Args: { "p_bank_transaction_id": string,"p_excluded"?: boolean }; Returns: {
              "account_id": string,
"amount": number,
"created_at": string,
"dedupe_hash": string,
"description": string,
"document_id": string | null,
"id": string,
"import_id": string | null,
"organization_id": string,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"rule_id": string | null,
"status": string,
"txn_date": string
            }
                          SetofOptions: {
        from: "*"
        to: "bank_transactions"
        isOneToOne: true
        isSetofReturn: false
      } },
"expenses_by":
{ Args: { "p_basis"?: string,"p_from": string,"p_group": string,"p_organization_id": string,"p_to": string }; Returns: {
              "amount": number,"document_count": number,"group_key": string,"label": string
            }[]
                           },
"expenses_by_account":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"amount": number,"code": string,"name": string
            }[]
                           },
"get_invitation":
{ Args: { "p_token": string }; Returns: {
              "email": string,"expires_at": string,"organization_name": string,"role_name": string
            }[]
                           },
"global_search":
{ Args: { "p_organization_id": string,"p_query": string }; Returns: {
              "document_type": Database["public"]['Enums']["document_type"],"id": string,"kind": string,"subtitle": string,"title": string
            }[]
                           },
"import_bank_transactions":
{ Args: { "p_account_id": string,"p_file_name": string,"p_format": string,"p_organization_id": string,"p_rows": Json }; Returns: {
              "account_id": string,
"created_at": string,
"created_by": string | null,
"file_name": string,
"format": string,
"id": string,
"organization_id": string,
"rows_imported": number,
"rows_skipped_duplicate": number
            }
                          SetofOptions: {
        from: "*"
        to: "bank_statement_imports"
        isOneToOne: true
        isSetofReturn: false
      } },
"ledger_lines":
{ Args: { "p_account_id"?: string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"code": string,"contact_name": string,"credit": number,"debit": number,"description": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"entry_date": string,"entry_kind": Database["public"]['Enums']["entry_kind"],"journal_entry_id": string,"journal_line_id": string,"line_no": number,"name": string,"number": string,"posted_at": string
            }[]
                           },
"mark_document_sent":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"match_bank_transaction":
{ Args: { "p_bank_transaction_id": string,"p_journal_line_ids": (string)[] }; Returns: {
              "account_id": string,
"amount": number,
"created_at": string,
"dedupe_hash": string,
"description": string,
"document_id": string | null,
"id": string,
"import_id": string | null,
"organization_id": string,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"rule_id": string | null,
"status": string,
"txn_date": string
            }
                          SetofOptions: {
        from: "*"
        to: "bank_transactions"
        isOneToOne: true
        isSetofReturn: false
      } },
"open_pos_session":
{ Args: { "p_opening_float": number,"p_register_id": string }; Returns: {
              "closed_at": string | null,
"closed_by": string | null,
"closing_notes": string | null,
"counted_cash": number | null,
"difference": number | null,
"expected_cash": number | null,
"id": string,
"opened_at": string,
"opened_by": string,
"opening_float": number,
"organization_id": string,
"over_short_document_id": string | null,
"register_id": string,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "pos_sessions"
        isOneToOne: true
        isSetofReturn: false
      } },
"percentage_tax_summary":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "gross_sales": number,"month": string,"rate": number,"receipts": number,"tax_accrued": number,"tax_on_receipts": number,"tax_on_sales": number
            }[]
                           },
"portal_document":
{ Args: { "p_document_id": string,"p_token": string }; Returns: string
                           },
"portal_organization":
{ Args: { "p_token": string }; Returns: string
                           },
"portal_payment_method_qr":
{ Args: { "p_method_id": string,"p_token": string }; Returns: string
                           },
"portal_report_payment":
{ Args: { "p_document_id": string,"p_report": Json,"p_token": string }; Returns: {
              "amount": number,
"contact_id": string,
"created_at": string,
"currency_code": string,
"decline_reason": string | null,
"document_id": string,
"id": string,
"note": string | null,
"organization_id": string,
"paid_on": string,
"payment_document_id": string | null,
"payment_method_id": string | null,
"proof_path": string | null,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "payment_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"portal_summary":
{ Args: { "p_token": string }; Returns: Json
                           },
"pos_sale":
{ Args: { "p_sale": Json,"p_session_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"pos_session_summary":
{ Args: { "p_session_id": string }; Returns: {
              "payment_method": string,"sales": number,"total": number
            }[]
                           },
"post_document":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"profit_and_loss":
{ Args: { "p_basis"?: string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_id": string,"account_subtype": Database["public"]['Enums']["account_subtype"],"account_type": Database["public"]['Enums']["account_type"],"amount": number,"code": string,"month": string,"name": string,"parent_id": string
            }[]
                           },
"purchase_lines_report":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "account_code": string,"account_name": string,"amount": number,"contact_id": string,"contact_name": string,"document_date": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"due_date": string,"item_id": string,"item_name": string,"number": string,"quantity": number,"status": Database["public"]['Enums']["document_status"],"total": number
            }[]
                           },
"queue_payment_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"reconciliation_lines":
{ Args: { "p_reconciliation_id": string }; Returns: {
              "amount": number,"cleared": boolean,"contact_name": string,"description": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"entry_date": string,"journal_line_id": string,"number": string,"statement_matched": boolean
            }[]
                           },
"refund_credit":
{ Args: { "p_header": Json,"p_source_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"reject_document":
{ Args: { "p_document_id": string,"p_reason": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"remove_allocation":
{ Args: { "p_allocation_id": string }; Returns: undefined
                           },
"revoke_portal_link":
{ Args: { "p_contact_id": string }; Returns: undefined
                           },
"run_due_recurring_schedules":
{ Args: Record<PropertyKey, never>; Returns: {
              "document_id": string,"schedule_id": string
            }[]
                           },
"run_recurring_schedules":
{ Args: { "p_organization_id": string }; Returns: {
              "document_id": string,"schedule_id": string
            }[]
                           },
"sales_by":
{ Args: { "p_basis"?: string,"p_from": string,"p_group": string,"p_organization_id": string,"p_to": string }; Returns: {
              "amount": number,"document_count": number,"group_key": string,"label": string,"quantity": number
            }[]
                           },
"sales_lines_report":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "amount": number,"contact_id": string,"contact_name": string,"document_date": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"due_date": string,"item_id": string,"item_name": string,"number": string,"quantity": number,"status": Database["public"]['Enums']["document_status"],"total": number
            }[]
                           },
"save_bank_account":
{ Args: { "p_account_id": string,"p_details": Json,"p_organization_id": string }; Returns: {
              "account_subtype": Database["public"]['Enums']["account_subtype"],
"account_type": Database["public"]['Enums']["account_type"],
"allow_manual_posting": boolean,
"code": string,
"created_at": string,
"created_by": string | null,
"currency_code": string | null,
"description": string | null,
"id": string,
"is_active": boolean,
"name": string,
"organization_id": string,
"parent_id": string | null,
"system_key": string | null,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "accounts"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_bank_rule":
{ Args: { "p_organization_id": string,"p_rule": Json,"p_rule_id": string }; Returns: {
              "account_id": string | null,
"amount_max": number | null,
"amount_min": number | null,
"category_account_id": string,
"contact_id": string | null,
"created_at": string,
"created_by": string | null,
"direction": string,
"id": string,
"is_active": boolean,
"match_text": string,
"name": string,
"organization_id": string,
"priority": number,
"tax_code_id": string | null,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "bank_rules"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_bom":
{ Args: { "p_bom": Json,"p_bom_id": string,"p_components": Json,"p_operations": Json,"p_organization_id": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"id": string,
"is_active": boolean,
"is_default": boolean,
"item_id": string,
"name": string,
"notes": string | null,
"organization_id": string,
"output_quantity": number,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "boms"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_budget":
{ Args: { "p_budget": Json,"p_budget_id": string,"p_lines": Json,"p_organization_id": string }; Returns: {
              "created_at": string,
"created_by": string | null,
"fiscal_year_start": string,
"id": string,
"name": string,
"notes": string | null,
"organization_id": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "budgets"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_contact":
{ Args: { "p_addresses"?: Json,"p_contact": Json,"p_contact_id": string,"p_organization_id": string,"p_persons"?: Json }; Returns: {
              "company_name": string | null,
"created_at": string,
"created_by": string | null,
"credit_limit": number | null,
"currency_code": string,
"default_purchase_withholding_code_id": string | null,
"default_sales_withholding_code_id": string | null,
"display_name": string,
"email": string | null,
"entity_type": string,
"id": string,
"is_active": boolean,
"is_customer": boolean,
"is_vendor": boolean,
"is_withholding_agent": boolean,
"notes": string | null,
"organization_id": string,
"payment_terms_id": string | null,
"phone": string | null,
"send_reminders": boolean,
"tin": string | null,
"tin_branch_code": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_status": string,
"website": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "contacts"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_customer_payment":
{ Args: { "p_allocations": Json,"p_document_id": string,"p_header": Json,"p_organization_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_fleet_asset":
{ Args: { "p_asset": Json,"p_asset_id": string,"p_organization_id": string }; Returns: {
              "capacity": string | null,
"created_at": string,
"created_by": string | null,
"driver_name": string | null,
"hourly_rate": number | null,
"id": string,
"kind": Database["public"]['Enums']["fleet_kind"],
"name": string,
"notes": string | null,
"organization_id": string,
"plate_number": string | null,
"process_id": string | null,
"status": Database["public"]['Enums']["fleet_status"],
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "fleet_assets"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_inventory_settings":
{ Args: { "p_allow_negative_stock": boolean,"p_costing_method": string,"p_organization_id": string }; Returns: undefined
                           },
"save_item":
{ Args: { "p_item": Json,"p_item_id": string,"p_organization_id": string,"p_process_ids"?: Json }; Returns: {
              "barcode": string | null,
"can_make": boolean,
"can_purchase": boolean,
"can_sell": boolean,
"cogs_account_id": string | null,
"created_at": string,
"created_by": string | null,
"description": string | null,
"id": string,
"image_path": string | null,
"inventory_account_id": string | null,
"is_active": boolean,
"item_type": Database["public"]['Enums']["item_type"],
"name": string,
"organization_id": string,
"preferred_vendor_id": string | null,
"purchase_account_id": string | null,
"purchase_description": string | null,
"purchase_price": number | null,
"purchase_tax_code_id": string | null,
"sales_account_id": string | null,
"sales_price": number | null,
"sales_tax_code_id": string | null,
"show_in_pos": boolean,
"sku": string | null,
"unit": string | null,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "items"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_journal_document":
{ Args: { "p_document_date": string,"p_document_id": string,"p_document_type": Database["public"]['Enums']["document_type"],"p_lines": Json,"p_notes": string,"p_organization_id": string,"p_post"?: boolean,"p_reference": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_payment_method":
{ Args: { "p_method": Json,"p_method_id": string,"p_organization_id": string }; Returns: {
              "account_name": string | null,
"account_number": string | null,
"created_at": string,
"created_by": string | null,
"deposit_account_id": string,
"id": string,
"instructions": string | null,
"is_active": boolean,
"kind": string,
"name": string,
"organization_id": string,
"qr_path": string | null,
"sort_order": number,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "payment_methods"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_pos_register":
{ Args: { "p_organization_id": string,"p_register": Json,"p_register_id": string }; Returns: {
              "card_account_id": string | null,
"cash_account_id": string,
"created_at": string,
"created_by": string | null,
"id": string,
"is_active": boolean,
"name": string,
"organization_id": string,
"receipt_footer": string | null,
"updated_at": string,
"updated_by": string | null,
"warehouse_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "pos_registers"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_process":
{ Args: { "p_organization_id": string,"p_process": Json,"p_process_id": string }; Returns: {
              "cost_basis": Database["public"]['Enums']["process_cost_basis"],
"created_at": string,
"created_by": string | null,
"description": string | null,
"id": string,
"is_active": boolean,
"name": string,
"organization_id": string,
"rate": number,
"unit": string | null,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "processes"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_production_order":
{ Args: { "p_complete": boolean,"p_components": Json,"p_document_id": string,"p_header": Json,"p_operations": Json,"p_organization_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_purchase_document":
{ Args: { "p_document_id": string,"p_document_type": Database["public"]['Enums']["document_type"],"p_header": Json,"p_lines": Json,"p_organization_id": string,"p_post"?: boolean }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_recurring_schedule":
{ Args: { "p_organization_id": string,"p_schedule_id": string,"p_settings": Json,"p_source_document_id"?: string }; Returns: {
              "auto_post": boolean,
"auto_send": boolean,
"contact_id": string | null,
"created_at": string,
"created_by": string | null,
"document_type": Database["public"]['Enums']["document_type"],
"end_date": string | null,
"frequency": string,
"id": string,
"interval_count": number,
"last_document_date": string | null,
"last_error": string | null,
"last_run_at": string | null,
"max_occurrences": number | null,
"name": string,
"next_index": number,
"next_run_date": string | null,
"occurrences": number,
"organization_id": string,
"run_as": string,
"start_date": string,
"status": string,
"template": NonNullable<Json>,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "recurring_schedules"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_sales_document":
{ Args: { "p_document_id": string,"p_document_type": Database["public"]['Enums']["document_type"],"p_header": Json,"p_lines": Json,"p_organization_id": string,"p_post"?: boolean }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_stock_document":
{ Args: { "p_document_id": string,"p_document_type": Database["public"]['Enums']["document_type"],"p_header": Json,"p_lines": Json,"p_organization_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_transfer":
{ Args: { "p_document_id": string,"p_header": Json,"p_organization_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_vendor_payment":
{ Args: { "p_allocations": Json,"p_document_id": string,"p_header": Json,"p_organization_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"save_warehouse":
{ Args: { "p_organization_id": string,"p_warehouse": Json,"p_warehouse_id": string }; Returns: {
              "address": string | null,
"code": string,
"created_at": string,
"created_by": string | null,
"id": string,
"is_active": boolean,
"is_default": boolean,
"name": string,
"organization_id": string,
"parent_id": string | null,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "warehouses"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_lock_date":
{ Args: { "p_lock_date": string,"p_organization_id": string }; Returns: {
              "base_currency": string,
"books_start_date": string,
"country_code": string,
"created_at": string,
"created_by": string | null,
"fiscal_year_start_month": number,
"id": string,
"lock_date": string | null,
"logo_path": string | null,
"name": string,
"slug": string,
"timezone": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "organizations"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_purchase_order_status":
{ Args: { "p_document_id": string,"p_status": Database["public"]['Enums']["document_status"] }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_quote_status":
{ Args: { "p_document_id": string,"p_status": Database["public"]['Enums']["document_status"] }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_reconciliation_lines":
{ Args: { "p_cleared": boolean,"p_journal_line_ids": (string)[],"p_reconciliation_id": string }; Returns: undefined
                           },
"set_recurring_schedule_status":
{ Args: { "p_schedule_id": string,"p_status": string }; Returns: {
              "auto_post": boolean,
"auto_send": boolean,
"contact_id": string | null,
"created_at": string,
"created_by": string | null,
"document_type": Database["public"]['Enums']["document_type"],
"end_date": string | null,
"frequency": string,
"id": string,
"interval_count": number,
"last_document_date": string | null,
"last_error": string | null,
"last_run_at": string | null,
"max_occurrences": number | null,
"name": string,
"next_index": number,
"next_run_date": string | null,
"occurrences": number,
"organization_id": string,
"run_as": string,
"start_date": string,
"status": string,
"template": NonNullable<Json>,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "recurring_schedules"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_sales_order_status":
{ Args: { "p_document_id": string,"p_status": Database["public"]['Enums']["document_status"] }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"setup_money_accounts":
{ Args: { "p_accounts": Json,"p_main_bank": Json,"p_organization_id": string }; Returns: {
              "account_subtype": Database["public"]['Enums']["account_subtype"],
"account_type": Database["public"]['Enums']["account_type"],
"allow_manual_posting": boolean,
"code": string,
"created_at": string,
"created_by": string | null,
"currency_code": string | null,
"description": string | null,
"id": string,
"is_active": boolean,
"name": string,
"organization_id": string,
"parent_id": string | null,
"system_key": string | null,
"updated_at": string,
"updated_by": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "accounts"
        isOneToOne: false
        isSetofReturn: true
      } },
"start_reconciliation":
{ Args: { "p_account_id": string,"p_organization_id": string,"p_statement_end_date": string,"p_statement_ending_balance": number }; Returns: {
              "account_id": string,
"cleared_balance": number | null,
"completed_at": string | null,
"completed_by": string | null,
"created_at": string,
"created_by": string | null,
"id": string,
"opening_balance": number,
"organization_id": string,
"statement_end_date": string,
"statement_ending_balance": number,
"status": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "bank_reconciliations"
        isOneToOne: true
        isSetofReturn: false
      } },
"stock_on_hand":
{ Args: { "p_organization_id": string,"p_warehouse_id"?: string }; Returns: {
              "average_cost": number,"item_id": string,"item_name": string,"quantity": number,"sku": string,"unit": string,"value": number,"warehouse_id": string,"warehouse_name": string
            }[]
                           },
"tax_profile_on":
{ Args: { "p_branch_id"?: string,"p_date": string,"p_organization_id": string }; Returns: {
              "branch_code": string,
"branch_id": string | null,
"business_style": string | null,
"cas_permit_no": string | null,
"country_code": string,
"created_at": string,
"created_by": string | null,
"effective_during": unknown,
"id": string,
"invoice_wording_overrides": NonNullable<Json>,
"organization_id": string,
"percentage_tax_basis": string,
"percentage_tax_enabled": boolean,
"percentage_tax_rate": number | null,
"registered_address": NonNullable<Json>,
"registered_name": string,
"registration_type": Database["public"]['Enums']["registration_type"],
"tin": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_rate": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "tax_profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"undo_bank_transaction":
{ Args: { "p_bank_transaction_id": string }; Returns: {
              "account_id": string,
"amount": number,
"created_at": string,
"dedupe_hash": string,
"description": string,
"document_id": string | null,
"id": string,
"import_id": string | null,
"organization_id": string,
"reference": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"rule_id": string | null,
"status": string,
"txn_date": string
            }
                          SetofOptions: {
        from: "*"
        to: "bank_transactions"
        isOneToOne: true
        isSetofReturn: false
      } },
"undo_reconciliation":
{ Args: { "p_reconciliation_id": string }; Returns: {
              "account_id": string,
"cleared_balance": number | null,
"completed_at": string | null,
"completed_by": string | null,
"created_at": string,
"created_by": string | null,
"id": string,
"opening_balance": number,
"organization_id": string,
"statement_end_date": string,
"statement_ending_balance": number,
"status": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "bank_reconciliations"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_tax_profile":
{ Args: { "p_branch_code": string,"p_business_style": string,"p_cas_permit_no": string,"p_percentage_tax_basis"?: string,"p_registered_address": Json,"p_registered_name": string,"p_tax_profile_id": string,"p_tin": string }; Returns: {
              "branch_code": string,
"branch_id": string | null,
"business_style": string | null,
"cas_permit_no": string | null,
"country_code": string,
"created_at": string,
"created_by": string | null,
"effective_during": unknown,
"id": string,
"invoice_wording_overrides": NonNullable<Json>,
"organization_id": string,
"percentage_tax_basis": string,
"percentage_tax_enabled": boolean,
"percentage_tax_rate": number | null,
"registered_address": NonNullable<Json>,
"registered_name": string,
"registration_type": Database["public"]['Enums']["registration_type"],
"tin": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_rate": number | null
            }
                          SetofOptions: {
        from: "*"
        to: "tax_profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"vat_by_contact":
{ Args: { "p_from": string,"p_organization_id": string,"p_side": string,"p_to": string }; Returns: {
              "contact_id": string,"contact_name": string,"exempt": number,"gross": number,"no_vat": number,"tax": number,"taxable": number,"tin": string,"zero_rated": number
            }[]
                           },
"vat_summary":
{ Args: { "p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "base": number,"code": string,"description": string,"rate": number,"side": string,"tax": number,"tax_code_id": string,"vat_treatment": Database["public"]['Enums']["vat_treatment"]
            }[]
                           },
"vat_threshold_status":
{ Args: { "p_as_of": string,"p_organization_id": string }; Returns: {
              "registration_type": Database["public"]['Enums']["registration_type"],"sales_12m": number,"threshold": number,"warning_ratio": number
            }[]
                           },
"vendor_statement":
{ Args: { "p_contact_id": string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "credit": number,"debit": number,"description": string,"document_id": string,"document_type": Database["public"]['Enums']["document_type"],"entry_date": string,"is_opening": boolean,"number": string
            }[]
                           },
"void_document":
{ Args: { "p_document_id": string,"p_reason"?: string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"withdraw_approval_request":
{ Args: { "p_document_id": string }; Returns: {
              "approval_note": string | null,
"approved_at": string | null,
"approved_by": string | null,
"balance_due": number,
"bom_id": string | null,
"branch_id": string | null,
"cash_account_id": string | null,
"contact_id": string | null,
"contact_snapshot": Json | null,
"created_at": string,
"created_by": string | null,
"currency_code": string,
"current_entry_id": string | null,
"discount_total": number,
"document_date": string,
"document_type": Database["public"]['Enums']["document_type"],
"due_date": string | null,
"exchange_rate": number,
"expiry_date": string | null,
"id": string,
"is_opening": boolean,
"notes": string | null,
"number": string | null,
"organization_id": string,
"payment_method": string | null,
"payment_terms_id": string | null,
"percentage_tax_total": number,
"pos_change": number | null,
"pos_session_id": string | null,
"pos_tendered": number | null,
"posted_at": string | null,
"posted_by": string | null,
"prices_include_tax": boolean,
"recurring_schedule_id": string | null,
"reference": string | null,
"sent_at": string | null,
"status": Database["public"]['Enums']["document_status"],
"submitted_at": string | null,
"submitted_by": string | null,
"subtotal": number,
"tax_profile_id": string | null,
"tax_total": number,
"terms_text": string | null,
"total": number,
"transfer_account_id": string | null,
"updated_at": string,
"updated_by": string | null,
"vat_exempt_amount": number,
"vatable_amount": number,
"vehicle_id": string | null,
"void_reason": string | null,
"voided_at": string | null,
"voided_by": string | null,
"withholding_on_payment": boolean,
"withholding_total": number,
"zero_rated_amount": number
            }
                          SetofOptions: {
        from: "*"
        to: "documents"
        isOneToOne: true
        isSetofReturn: false
      } },
"withholding_summary":
{ Args: { "p_direction": string,"p_from": string,"p_organization_id": string,"p_to": string }; Returns: {
              "atc": string,"contact_id": string,"contact_name": string,"description": string,"income_payment": number,"rate": number,"tax_code_id": string,"tax_withheld": number,"tin": string
            }[]
                           }
          }
          Enums: {
            "account_subtype": "cash"|"bank"|"e_wallet"|"accounts_receivable"|"other_current_asset"|"input_tax"|"withholding_receivable"|"inventory"|"fixed_asset"|"accumulated_depreciation"|"other_asset"|"accounts_payable"|"credit_card"|"other_current_liability"|"output_tax"|"tax_payable"|"long_term_liability"|"equity"|"retained_earnings"|"opening_balance_equity"|"income"|"other_income"|"cost_of_goods_sold"|"expense"|"other_expense","account_type": "asset"|"liability"|"equity"|"income"|"expense","document_status": "draft"|"pending_approval"|"posted"|"open"|"partially_paid"|"paid"|"void"|"accepted"|"declined"|"expired"|"closed","document_type": "quote"|"sales_order"|"invoice"|"credit_note"|"customer_payment"|"customer_refund"|"sales_receipt"|"purchase_order"|"bill"|"vendor_credit"|"vendor_payment"|"vendor_refund"|"expense"|"journal"|"opening_balance"|"transfer"|"bank_deposit"|"inventory_adjustment"|"transfer_order"|"assembly_order"|"work_order","entry_kind": "original"|"reversal"|"application"|"fx_revaluation","fleet_kind": "vehicle"|"machine","fleet_status": "active"|"maintenance"|"retired","item_type": "service"|"non_inventory"|"inventory"|"assembly","member_status": "active"|"suspended","process_cost_basis": "per_hour"|"per_unit"|"fixed","registration_type": "vat_registered"|"non_vat"|"exempt","tax_kind": "vat"|"percentage"|"withholding","vat_treatment": "vatable"|"exempt"|"zero_rated"|"non_vat_supplier"|"none"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "account_subtype": ["cash", "bank", "e_wallet", "accounts_receivable", "other_current_asset", "input_tax", "withholding_receivable", "inventory", "fixed_asset", "accumulated_depreciation", "other_asset", "accounts_payable", "credit_card", "other_current_liability", "output_tax", "tax_payable", "long_term_liability", "equity", "retained_earnings", "opening_balance_equity", "income", "other_income", "cost_of_goods_sold", "expense", "other_expense"],"account_type": ["asset", "liability", "equity", "income", "expense"],"document_status": ["draft", "pending_approval", "posted", "open", "partially_paid", "paid", "void", "accepted", "declined", "expired", "closed"],"document_type": ["quote", "sales_order", "invoice", "credit_note", "customer_payment", "customer_refund", "sales_receipt", "purchase_order", "bill", "vendor_credit", "vendor_payment", "vendor_refund", "expense", "journal", "opening_balance", "transfer", "bank_deposit", "inventory_adjustment", "transfer_order", "assembly_order", "work_order"],"entry_kind": ["original", "reversal", "application", "fx_revaluation"],"fleet_kind": ["vehicle", "machine"],"fleet_status": ["active", "maintenance", "retired"],"item_type": ["service", "non_inventory", "inventory", "assembly"],"member_status": ["active", "suspended"],"process_cost_basis": ["per_hour", "per_unit", "fixed"],"registration_type": ["vat_registered", "non_vat", "exempt"],"tax_kind": ["vat", "percentage", "withholding"],"vat_treatment": ["vatable", "exempt", "zero_rated", "non_vat_supplier", "none"]
          }
        }
} as const
