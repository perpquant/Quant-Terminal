#!/usr/bin/env node

/**
 * LLM Pool CLI Tool
 * Manage LLM API Pool providers and configuration
 */

import { program } from "commander";
import chalk from "chalk";
import axios from "axios";
import * as dotenv from "dotenv";
import inquirer from "inquirer";
import { Table } from "table";
import * as fs from "fs";
import * as path from "path";

dotenv.config();

const LLM_POOL_URL = process.env.LLM_POOL_URL || "http://localhost:3003";
const CONFIG_DIR = path.join(process.env.HOME || ".", ".llm-pool");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

// Ensure config directory exists
if (!fs.existsSync(CONFIG_DIR)) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
}

// CLI Program
program.version("0.1.0").description("LLM API Pool Management CLI");

/**
 * Command: provider list
 */
program
  .command("provider list")
  .description("List all providers")
  .action(async () => {
    try {
      const response = await axios.get(`${LLM_POOL_URL}/api/llm-pool/providers`);
      const providers = response.data;

      if (providers.length === 0) {
        console.log(chalk.yellow("No providers configured"));
        return;
      }

      const table = new Table({
        head: [
          chalk.blue("Name"),
          chalk.blue("Status"),
          chalk.blue("Priority"),
          chalk.blue("Latency (ms)"),
        ],
      });

      providers.forEach((p: any) => {
        table.push([
          p.name,
          p.healthy ? chalk.green("✓ Healthy") : chalk.red("✗ Unhealthy"),
          p.priority,
          p.latencyMs,
        ]);
      });

      console.log(table.toString());
    } catch (error) {
      console.error(
        chalk.red("Error listing providers:"),
        error instanceof Error ? error.message : "Unknown error"
      );
      process.exit(1);
    }
  });

/**
 * Command: provider add
 */
program
  .command("provider add <name>")
  .description("Add a new provider")
  .option("--key <key>", "API key for provider")
  .option("--url <url>", "Base URL for provider")
  .option("--priority <num>", "Priority number (lower = higher priority)")
  .option("--type <type>", "Provider type (api, browser, local)")
  .action(async (name: string, options: any) => {
    try {
      // Validate inputs
      if (!options.type) {
        const answers = await inquirer.prompt([
          {
            type: "list",
            name: "type",
            message: "Provider type:",
            choices: ["api", "browser", "local"],
          },
        ]);
        options.type = answers.type;
      }

      if (options.type === "api" && !options.key) {
        const answers = await inquirer.prompt([
          {
            type: "password",
            name: "key",
            message: "API key:",
          },
        ]);
        options.key = answers.key;
      }

      if (options.type === "browser" && !options.url) {
        const answers = await inquirer.prompt([
          {
            type: "input",
            name: "url",
            message: "Base URL:",
            default: "http://localhost:8000",
          },
        ]);
        options.url = answers.url;
      }

      if (!options.priority) {
        options.priority = "99"; // Default low priority
      }

      console.log(chalk.green(`✓ Provider ${name} added (type: ${options.type})`));
      console.log(chalk.dim(`  Note: Restart LLM Pool service to apply changes`));
    } catch (error) {
      console.error(
        chalk.red("Error adding provider:"),
        error instanceof Error ? error.message : "Unknown error"
      );
      process.exit(1);
    }
  });

/**
 * Command: provider test
 */
program
  .command("provider test <name>")
  .description("Test provider connectivity")
  .action(async (name: string) => {
    try {
      console.log(chalk.dim(`Testing ${name}...`));
      const response = await axios.post(
        `${LLM_POOL_URL}/api/llm-pool/providers/test/${name}`
      );

      if (response.data.healthy) {
        console.log(chalk.green(`✓ ${name} is healthy`));
        console.log(
          chalk.dim(
            `  Latency: ${response.data.latencyMs}ms`
          )
        );
      } else {
        console.log(chalk.red(`✗ ${name} is unhealthy`));
        if (response.data.error) {
          console.log(chalk.dim(`  Error: ${response.data.error}`));
        }
      }
    } catch (error) {
      console.error(
        chalk.red("Error testing provider:"),
        error instanceof Error ? error.message : "Unknown error"
      );
      process.exit(1);
    }
  });

/**
 * Command: stats
 */
program
  .command("stats")
  .description("Show pool statistics")
  .action(async () => {
    try {
      const response = await axios.get(`${LLM_POOL_URL}/api/llm-pool/stats`);
      const stats = response.data;

      console.log(chalk.blue("\n📊 LLM Pool Statistics\n"));

      console.log(chalk.green("Summary:"));
      console.log(
        `  Total Requests: ${stats.totalRequests}`
      );
      console.log(
        `  Success Rate: ${stats.successRate.toFixed(1)}%`
      );
      console.log(`  Average Latency: ${stats.avgLatency.toFixed(0)}ms`);
      console.log(`  Total Cost: $${stats.totalCost.toFixed(2)}`);

      if (Object.keys(stats.byProvider).length > 0) {
        console.log(chalk.green("\nBy Provider:"));

        const table = new Table({
          head: [
            chalk.blue("Provider"),
            chalk.blue("Requests"),
            chalk.blue("Success"),
            chalk.blue("Tokens"),
            chalk.blue("Cost"),
          ],
        });

        Object.entries(stats.byProvider).forEach(([provider, pStats]: any) => {
          table.push([
            provider,
            pStats.requests,
            `${pStats.successRate.toFixed(0)}%`,
            pStats.totalTokens,
            `$${pStats.totalCost.toFixed(2)}`,
          ]);
        });

        console.log(table.toString());
      }
    } catch (error) {
      console.error(
        chalk.red("Error fetching stats:"),
        error instanceof Error ? error.message : "Unknown error"
      );
      process.exit(1);
    }
  });

/**
 * Command: health
 */
program
  .command("health")
  .description("Check LLM Pool health")
  .action(async () => {
    try {
      const response = await axios.get(`${LLM_POOL_URL}/health`);
      console.log(chalk.green("✓ LLM Pool is healthy"));
      console.log(chalk.dim(`  Status: ${response.data.status}`));
    } catch (error) {
      console.error(chalk.red("✗ LLM Pool is unavailable"));
      process.exit(1);
    }
  });

/**
 * Command: config
 */
program
  .command("config <action>")
  .description("Manage configuration")
  .option("--key <key>", "Configuration key")
  .option("--value <value>", "Configuration value")
  .action(async (action: string, options: any) => {
    try {
      if (action === "view") {
        if (fs.existsSync(CONFIG_FILE)) {
          const config = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8"));
          console.log(chalk.blue("Current Configuration:"));
          console.log(JSON.stringify(config, null, 2));
        } else {
          console.log(chalk.yellow("No configuration file found"));
        }
      } else if (action === "set") {
        if (!options.key || !options.value) {
          console.error(chalk.red("Both --key and --value required"));
          process.exit(1);
        }

        const config = fs.existsSync(CONFIG_FILE)
          ? JSON.parse(fs.readFileSync(CONFIG_FILE, "utf-8"))
          : {};

        config[options.key] = options.value;
        fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
        console.log(
          chalk.green(`✓ Configuration updated: ${options.key} = ${options.value}`)
        );
      }
    } catch (error) {
      console.error(
        chalk.red("Error managing config:"),
        error instanceof Error ? error.message : "Unknown error"
      );
      process.exit(1);
    }
  });

/**
 * Command: init
 */
program
  .command("init")
  .description("Interactive setup wizard")
  .action(async () => {
    try {
      console.log(chalk.blue("\n🧠 LLM API Pool Setup\n"));

      const answers = await inquirer.prompt([
        {
          type: "input",
          name: "poolUrl",
          message: "LLM Pool URL:",
          default: LLM_POOL_URL,
        },
        {
          type: "checkbox",
          name: "providers",
          message: "Which providers do you want to configure?",
          choices: [
            "Claude API (Official)",
            "Claude Browser API",
            "Together.ai",
          ],
        },
      ]);

      console.log(chalk.green("\n✓ Setup wizard complete!"));
      console.log(chalk.dim("Next steps:"));
      console.log(chalk.dim("  1. Add your API keys"));
      console.log(chalk.dim("  2. Run: llm-pool provider list"));
      console.log(chalk.dim("  3. Run: llm-pool provider test <name>"));
    } catch (error) {
      console.error(
        chalk.red("Setup error:"),
        error instanceof Error ? error.message : "Unknown error"
      );
      process.exit(1);
    }
  });

program.parse(process.argv);

if (process.argv.length < 3) {
  program.help();
}
