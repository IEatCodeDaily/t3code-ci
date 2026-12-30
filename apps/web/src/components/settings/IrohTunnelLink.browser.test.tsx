import type { AccessSettingsEnvironment } from "@t3tools/client-runtime/access-settings";
import type { AuthAccessSnapshot } from "@t3tools/contracts/auth";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as DateTime from "effect/DateTime";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

const mocks = vi.hoisted(() => ({
  snapshot: null as AuthAccessSnapshot | null,
  created: 0,
}));

vi.mock(import("@t3tools/client-runtime/state/auth"), async (original) => ({
  ...(await original()),
  rereadAuthAccess: () => mocks.snapshot,
}));
vi.mock(import("~/state/session"), async (original) => ({
  ...(await original()),
  readEnvironmentScope: () => true,
  useEnvironmentScope: () => true,
  useEnvironmentSessionState: (() => ({ data: null })) as never,
}));
vi.mock(import("~/state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: (() => ({
    data: { type: "snapshot", payload: mocks.snapshot },
  })) as never,
}));
vi.mock(import("~/state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: (() => async () => {
    mocks.created += 1;
    return AsyncResult.success({
      id: `link-${mocks.created}`,
      credential: `CODE${mocks.created}`,
      expiresAt: DateTime.makeUnsafe("2999-01-01T00:00:00.000Z"),
    });
  }) as never,
}));

import { render } from "../../../test/render";
import { AppAtomRegistryProvider } from "../../rpc/atomRegistry";
import { IrohTunnelLinks } from "./IrohTunnelLink";

const access = (...ids: ReadonlyArray<string>) =>
  ({
    pairingLinks: ids.map((id) => ({ id })),
    clientSessions: [],
  }) as unknown as AuthAccessSnapshot;

it("stops offering a link once another machine has used it", async () => {
  mocks.snapshot = access();
  const entry = {
    environment: {
      environmentId: EnvironmentId.make("environment-1"),
      label: "Desk",
      canCreateLink: true,
    },
    config: {
      directEndpoints: [{ kind: "iroh", httpBaseUrl: `iroh://${"ab".repeat(32)}/` }],
    },
  } as unknown as AccessSettingsEnvironment;
  await using _screen = await render(
    <AppAtomRegistryProvider>
      <IrohTunnelLinks environments={[entry]} />
    </AppAtomRegistryProvider>,
  );
  const copy = page.getByRole("button", { name: "Copy link" });

  await page.getByRole("button", { name: "Show link" }).click();
  // The list from before the link was made does not name it, and must not end it.
  await expect.element(copy).toBeVisible();

  mocks.snapshot = access();
  await expect
    .element(page.getByText("This pairing link has been used, revoked, or has expired."))
    .toBeVisible();
  await expect.element(copy).not.toBeInTheDocument();

  await page.getByRole("button", { name: "New link" }).click();
  await expect.element(copy).toBeVisible();
});
