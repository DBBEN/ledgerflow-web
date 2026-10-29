import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { ACCESS } from "@/lib/access";
import { formatMoney, toDecimal } from "@/lib/money";
import { DeleteRuleButton, RuleDialog } from "@/features/banking/components/rule-dialog";
import { getBankingLookups, listBankRules } from "@/features/banking/queries";
import type { BankRuleInput } from "@/features/banking/schemas";

export const metadata: Metadata = { title: "Bank rules" };

const DIRECTION = { any: "In or out", in: "Money in", out: "Money out" } as Record<string, string>;

export default async function BankRulesPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, ACCESS.bankTransactions);
  const [rules, lookups] = await Promise.all([listBankRules(context.organization.id), getBankingLookups(context.organization.id)]);
  const canManage = can(context, "banking.transactions.manage");
  const currency = context.organization.base_currency;
  const empty: BankRuleInput = {
    name: "",
    matchText: "",
    direction: "out",
    accountId: "",
    amountMin: "",
    amountMax: "",
    categoryAccountId: "",
    contactId: "",
    taxCodeId: "",
    priority: 100,
    isActive: true,
  };
  const range = (min: string | null, max: string | null) =>
    min && max ? `${formatMoney(min, currency)} – ${formatMoney(max, currency)}` : min ? `from ${formatMoney(min, currency)}` : max ? `up to ${formatMoney(max, currency)}` : "Any amount";

  return (
    <>
      <PageHeader
        title="Bank rules"
        description="When an imported line's description contains the text, the rule fills in how to record it. You still confirm each line."
        actions={
          canManage ? (
            <RuleDialog
              orgSlug={orgSlug}
              defaultValues={empty}
              lookups={lookups}
              trigger={
                <Button>
                  <PlusIcon />
                  New rule
                </Button>
              }
            />
          ) : null
        }
      />
      {rules.length === 0 ? (
        <EmptyState title="No rules yet" description="For example: description contains MERALCO → Utilities Expense with VAT 12%." />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">Priority</TableHead>
                <TableHead>Rule</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Record to</TableHead>
                <TableHead className="text-right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rules.map((r) => (
                <TableRow key={r.id} className={r.is_active ? undefined : "opacity-60"}>
                  <TableCell className="tabular-nums">{r.priority}</TableCell>
                  <TableCell>
                    <div className="font-medium">{r.name}</div>
                    {!r.is_active ? <Badge variant="secondary">Inactive</Badge> : null}
                  </TableCell>
                  <TableCell className="whitespace-normal text-sm">
                    Description contains “{r.match_text}”
                    <div className="text-xs text-muted-foreground">
                      {DIRECTION[r.direction]} · {range(r.amount_min, r.amount_max)} · {r.account ? r.account.name : "every account"}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-normal text-sm">
                    {r.category ? `${r.category.code} ${r.category.name}` : ""}
                    <div className="text-xs text-muted-foreground">{[r.contacts?.display_name, r.tax_codes?.code].filter(Boolean).join(" · ")}</div>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {canManage ? (
                      <>
                        <RuleDialog
                          orgSlug={orgSlug}
                          ruleId={r.id}
                          lookups={lookups}
                          defaultValues={{
                            name: r.name,
                            matchText: r.match_text,
                            direction: r.direction as BankRuleInput["direction"],
                            accountId: r.account_id ?? "",
                            amountMin: r.amount_min ? toDecimal(r.amount_min).toFixed(2) : "",
                            amountMax: r.amount_max ? toDecimal(r.amount_max).toFixed(2) : "",
                            categoryAccountId: r.category_account_id,
                            contactId: r.contact_id ?? "",
                            taxCodeId: r.tax_code_id ?? "",
                            priority: r.priority,
                            isActive: r.is_active,
                          }}
                          trigger={
                            <Button variant="ghost" size="sm">
                              Edit
                            </Button>
                          }
                        />
                        <DeleteRuleButton orgSlug={orgSlug} ruleId={r.id} />
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
