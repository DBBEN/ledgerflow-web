import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmButtonForm } from "@/features/settings/components/confirm-forms";
import { PageHeader } from "@/components/shared/page-header";
import { can, getOrgContext, requireAccess } from "@/lib/org-context";
import { settingsAccess } from "@/features/settings/sections";
import { createClient } from "@/lib/supabase/server";
import { InviteForm, MemberRoleSelect } from "@/features/settings/components/user-forms";

export const metadata: Metadata = { title: "Users and roles" };

const ROLE_ORDER = ["admin", "accountant", "staff", "cashier", "read_only"];

export default async function UsersSettingsPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const context = await getOrgContext(orgSlug);
  requireAccess(context, settingsAccess("users"));
  const orgId = context.organization.id;
  const canManage = can(context, "settings.users.manage");
  const supabase = await createClient();

  const [{ data: members }, { data: roles }, { data: invitations }] = await Promise.all([
    supabase.from("organization_members").select("id, user_id, role_id, status, joined_at").eq("organization_id", orgId).order("joined_at"),
    supabase.from("roles").select("id, name, system_key, description").eq("organization_id", orgId),
    canManage
      ? supabase
          .from("organization_invitations")
          .select("id, email, role_id, expires_at")
          .eq("organization_id", orgId)
          .is("accepted_at", null)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role_id: string; expires_at: string }[] }),
  ]);

  const userIds = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", userIds)
    : { data: [] };
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
  const sortedRoles = [...(roles ?? [])].sort((a, b) => ROLE_ORDER.indexOf(a.system_key ?? "") - ROLE_ORDER.indexOf(b.system_key ?? ""));
  const roleOptions = sortedRoles.map((r) => ({ id: r.id, name: r.name }));
  const roleName = new Map(sortedRoles.map((r) => [r.id, r.name]));

  return (
    <>
      <PageHeader title="Users and roles" />
      <div className="space-y-6">
        {canManage ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Invite someone</CardTitle>
            </CardHeader>
            <CardContent>
              <InviteForm orgSlug={orgSlug} roles={roleOptions} />
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Members</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  {canManage ? <TableHead className="w-24" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(members ?? []).map((m) => {
                  const profile = profileById.get(m.user_id);
                  const isSelf = m.user_id === context.userId;
                  return (
                    <TableRow key={m.id}>
                      <TableCell>
                        <div className="font-medium">
                          {profile?.full_name ?? profile?.email ?? "Member"} {isSelf ? <span className="text-xs text-muted-foreground">(you)</span> : null}
                        </div>
                        <div className="text-xs text-muted-foreground">{profile?.email}</div>
                      </TableCell>
                      <TableCell>
                        {canManage ? (
                          <MemberRoleSelect orgSlug={orgSlug} memberId={m.id} roleId={m.role_id} roles={roleOptions} />
                        ) : (
                          roleName.get(m.role_id)
                        )}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          {isSelf ? null : (
                            <ConfirmButtonForm
                              kind="remove-member"
                              orgSlug={orgSlug}
                              id={m.id}
                              label="Remove"
                              title={`Remove ${profile?.full_name ?? profile?.email ?? "this member"}?`}
                              description="They lose access to this organization immediately. Their past work stays in the history."
                            />
                          )}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {canManage && invitations?.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pending invitations</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableBody>
                  {invitations.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell>{i.email}</TableCell>
                      <TableCell>{roleName.get(i.role_id)}</TableCell>
                      <TableCell className="text-muted-foreground">Expires {new Date(i.expires_at).toLocaleDateString("en-PH")}</TableCell>
                      <TableCell className="text-right">
                        <ConfirmButtonForm
                          kind="revoke-invitation"
                          orgSlug={orgSlug}
                          id={i.id}
                          label="Revoke"
                          title={`Revoke the invitation for ${i.email}?`}
                          description="The invitation link stops working."
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Roles</CardTitle>
            <CardDescription>Custom roles with your own permission sets come in a later phase.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="space-y-2 text-sm">
              {sortedRoles.map((r) => (
                <div key={r.id} className="flex flex-col sm:flex-row sm:gap-3">
                  <dt className="w-28 shrink-0 font-medium">{r.name}</dt>
                  <dd className="text-muted-foreground">{r.description}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
