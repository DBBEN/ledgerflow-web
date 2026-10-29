import { notFound } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Money } from "@/components/shared/money";
import { testPaymentsAllowed } from "@/lib/payments";
import { getPortalIntent } from "@/features/portal/server";
import { finishTestCheckout } from "@/features/portal/actions";

// The test gateway's checkout (development and end-to-end tests only): no real money moves.
export default async function TestCheckoutPage({ params }: { params: Promise<{ token: string; intentId: string }> }) {
  const { token, intentId } = await params;
  if (!testPaymentsAllowed()) notFound();
  const intent = await getPortalIntent(token, intentId);
  if (!intent || intent.provider !== "test") notFound();

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle role="heading" aria-level={1}>Test checkout</CardTitle>
        <CardDescription>A pretend payment page for trying online payments. No money moves.</CardDescription>
      </CardHeader>
      <CardContent className="text-3xl font-semibold">
        <Money value={String(intent.amount)} currency={intent.currency_code} />
      </CardContent>
      <CardFooter className="gap-2">
        {intent.status === "pending" ? (
          <>
            <form action={finishTestCheckout.bind(null, token, intentId, "paid")}>
              <Button type="submit">Pay now</Button>
            </form>
            <form action={finishTestCheckout.bind(null, token, intentId, "cancelled")}>
              <Button type="submit" variant="outline">
                Cancel
              </Button>
            </form>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This payment is {intent.status}.</p>
        )}
      </CardFooter>
    </Card>
  );
}
