import { PrismaClient } from "@prisma/client";
import * as fs from "fs";
import * as path from "path";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // Load seed data from JSON files
  const seedDataPath = path.join(__dirname, "../seed-data.json");
  const benchmarksConfigPath = path.join(__dirname, "../benchmarks-config.json");

  const seedData = JSON.parse(fs.readFileSync(seedDataPath, "utf-8"));
  const benchmarksConfig = JSON.parse(
    fs.readFileSync(benchmarksConfigPath, "utf-8")
  );

  // Seed Epoch Mind data
  console.log("📚 Seeding Epoch Mind seed data...");
  const existingSeed = await prisma.epochSeed.findFirst();

  if (!existingSeed) {
    await prisma.epochSeed.create({
      data: {
        mission_statement: seedData.mission_statement,
        values: seedData.values,
        interests: seedData.interests,
        past_projects_json: JSON.stringify(seedData.past_projects),
        decision_rules_json: JSON.stringify(seedData.decision_rules),
      },
    });
    console.log("✅ Epoch Mind seed data created");
  } else {
    console.log("⏭️  Epoch Mind seed data already exists");
  }

  // Seed benchmark templates
  console.log("📏 Seeding benchmark templates...");

  // Default benchmarks
  for (const benchmark of benchmarksConfig.default_benchmarks) {
    const existing = await prisma.benchmarkTemplate.findFirst({
      where: {
        type: benchmark.type,
        project_name: null,
      },
    });

    if (!existing) {
      await prisma.benchmarkTemplate.create({
        data: {
          name: benchmark.description,
          type: benchmark.type,
          tool: benchmark.tool || null,
          config: JSON.stringify(benchmark),
          description: benchmark.description,
          is_default: true,
          project_name: null,
        },
      });
      console.log(`  ✅ Created default benchmark: ${benchmark.type}`);
    }
  }

  // Project-specific benchmark overrides
  for (const [projectName, overrides] of Object.entries(
    benchmarksConfig.project_overrides
  )) {
    if (Array.isArray(overrides)) {
      for (const override of overrides) {
        const existing = await prisma.benchmarkTemplate.findFirst({
          where: {
            type: override.type,
            project_name: projectName as string,
          },
        });

        if (!existing) {
          await prisma.benchmarkTemplate.create({
            data: {
              name: override.description,
              type: override.type,
              tool: override.tool || null,
              config: JSON.stringify(override),
              description: override.description,
              is_default: false,
              project_name: projectName as string,
            },
          });
          console.log(
            `  ✅ Created project override: ${projectName} - ${override.type}`
          );
        }
      }
    }
  }

  console.log("✅ Seed complete!");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
