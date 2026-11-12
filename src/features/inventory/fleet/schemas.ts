import { z } from "zod";
import { isMoneyString } from "@/lib/money";

export const FLEET_STATUS_LABELS = { active: "Active", maintenance: "In maintenance", retired: "Retired" } as const;
export type FleetStatus = keyof typeof FLEET_STATUS_LABELS;
export type FleetKind = "vehicle" | "machine";

export const fleetAssetSchema = z.object({
  kind: z.enum(["vehicle", "machine"]),
  name: z.string().trim().min(1, "Enter a name").max(120),
  status: z.enum(["active", "maintenance", "retired"]),
  plateNumber: z.string().trim().max(20),
  driverName: z.string().trim().max(120),
  capacity: z.string().trim().max(60),
  processId: z.string(),
  hourlyRate: z.string().trim().refine((v) => v === "" || isMoneyString(v, 4), "Enter a rate like 350.00"),
  notes: z.string().trim().max(500),
});

export type FleetAssetInput = z.input<typeof fleetAssetSchema>;

export const emptyFleetAsset = (kind: FleetKind): FleetAssetInput => ({
  kind,
  name: "",
  status: "active",
  plateNumber: "",
  driverName: "",
  capacity: "",
  processId: "",
  hourlyRate: "",
  notes: "",
});
