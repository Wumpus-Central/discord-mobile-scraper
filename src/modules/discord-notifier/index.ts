import { logger } from "#src/logger.js";
import type { StepHandler } from "#src/pipeline.js";
import type { ParsedVersion } from "#src/utils/discord-version.js";
import type { ExperimentCounts, ExperimentsDiff } from "#src/utils/experiments.js";
import { EmbedBuilder, executeWebhook } from "#src/modules/discord/index.js";
import { buildChangesField } from "./changes-field.js";

const log = logger.child({ module: "discord-notifier" });

interface Stats {
  modules: number;
  source: number;
  runtime: number;
  hermesVersion: string;
  bundleSize: number;
}

function formatMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export const discordNotifier: StepHandler = async (ctx) => {
  const version = ctx.state["version"] as ParsedVersion | undefined;
  const stats = ctx.state["stats"] as Stats | undefined;
  const sourceCommit = ctx.state["sourceCommit"] as string | null | undefined;
  const experimentsCount = ctx.state["experimentsCount"] as ExperimentCounts | undefined;
  const experimentsDiff = ctx.state["experimentsDiff"] as ExperimentsDiff | undefined;

  if (!version || !stats || !sourceCommit) {
    log.info("Skipping notification - missing version, stats or commit");
    return ctx;
  }

  const embed = new EmbedBuilder()
    .title(`Alpha - ${version.major}.${version.minor}`)
    .url(`https://github.com/Wumpus-Central/discord-mobile-datamining/commit/${sourceCommit}`)
    .color(5793266)
    .addField("Modules", `**${stats.modules}**`, true)
    .addField("Source files", String(stats.source), true)
    .addField("Runtime files", String(stats.runtime), true)
    .addField("Hermes", `HBC **v${stats.hermesVersion}**`, true)
    .addField("Bundle size", formatMB(stats.bundleSize), true);

  if (experimentsCount) {
    const parts = [
      `**${experimentsCount.total}** total`,
      `${experimentsCount.apex} apex`,
      `${experimentsCount.legacy} legacy`,
    ];
    if (experimentsCount.native > 0) parts.push(`${experimentsCount.native} native`);
    if (experimentsCount.settings > 0) parts.push(`${experimentsCount.settings} settings`);

    embed.addField("Experiments", parts.join(" · "), true);
  }

  if (experimentsDiff) {
    const changesField = buildChangesField(experimentsDiff);
    if (changesField) {
      embed.addField(changesField.name, changesField.value);
    }
  }

  await executeWebhook({ embeds: [embed.build()] });

  log.info("Update notification sent to Discord");

  return ctx;
};
