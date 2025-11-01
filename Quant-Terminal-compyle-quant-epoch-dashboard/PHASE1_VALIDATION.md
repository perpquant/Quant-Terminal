# Phase 1 Validation & Testing Guide

**Document Status:** Phase 1 Testing Specification
**Date:** October 31, 2025
**Purpose:** Validate core pipeline functionality before proceeding to Phase 2

---

## Important Clarification: Time-to-Product (TTP) Metrics

### Phase 1 Scope
Phase 1 establishes the **framework and pipeline** but does NOT include agent execution. Therefore:

**Phase 1 TTP Metric:** Idea submission → Project structure created + Tasks generated
- Target: <2 minutes (framework only)
- Includes: Idea intake, Epoch Mind analysis, project creation, task generation
- Does NOT include: Agent execution time

**Real TTP Metric (Phase 3+):** Idea submission → Agent-completed delivery → Publication
- Measured after Phase 2 (agent framework) and Phase 3 (specialized workforce)
- Agents work autonomously 24/7 - **NO TIME PRESSURE**
- TTP varies based on project complexity:
  - Simple projects (research, docs): 4-24 hours
  - Medium projects (components, tools): 1-3 days
  - Complex projects (full applications): 3-7 days
  - **No deadline = no rush - quality over speed**
- Real TTP = idea → agent execution → proper technical PRD/PR → publication

### Key Understanding
- **Phase 1 Success:** Ideas flow through system, tasks ready for agents
- **Phase 3+ Success:** Agents complete work autonomously at their own pace
- **No pressure metrics:** System runs 24/7, work happens as needed
- **Quality focus:** Each delivery includes full technical documentation

---

## Phase 1 Validation Checklist

### Prerequisites
- [ ] Docker & Docker Compose installed
- [ ] Claude API key obtained
- [ ] `.env` file configured with all secrets
- [ ] Port 3000, 3001, 3002, 3010, 5432 available
- [ ] At least 4GB RAM + 10GB disk available

---

## Test 1: System Startup & Health

**Objective:** Verify all services start correctly with proper dependencies

**Steps:**
```bash
# 1. Ensure clean state
docker-compose down -v

# 2. Start all services
docker-compose up

# 3. Monitor startup in separate terminal
docker-compose ps

# 4. Check health of each service
curl http://localhost:3000/health
curl http://localhost:3001/health
curl http://localhost:3002/health
curl http://localhost:3010/api/v1/version
```

**Expected Results:**
- All 5 services running (postgres, gitea, epoch-mind, pipeline, dashboard)
- All health checks return `{"status": "healthy", "service": "..."}`
- Dashboard loads at `http://localhost:3000`
- Gitea loads at `http://localhost:3010`
- No errors in logs

**Success Criteria:**
- ✅ All containers healthy
- ✅ No startup errors
- ✅ Startup sequence respected (postgres → gitea → epoch-mind → dashboard/pipeline)

---

## Test 2: Database & Seed Data

**Objective:** Verify database schema, migrations, and seed data loaded correctly

**Steps:**
```bash
# 1. Check database connection
docker-compose exec postgres psql -U epoch -d epoch_db -c "SELECT COUNT(*) FROM epoch_seed;"

# 2. Verify seed data loaded
docker-compose exec dashboard npm run prisma:migrate

# 3. Check tables created
docker-compose exec postgres psql -U epoch -d epoch_db -c "\dt"

# 4. Verify Epoch Mind seed data
docker-compose exec postgres psql -U epoch -d epoch_db -c "SELECT * FROM epoch_seed LIMIT 1;"
```

**Expected Results:**
- Epoch Mind seed data exists (1 row)
- All tables created (ideas, projects, tasks, activity_log, etc.)
- Benchmark templates loaded

**Success Criteria:**
- ✅ Database connected
- ✅ Schema migrations applied
- ✅ Seed data loaded
- ✅ Tables have correct structure

---

## Test 3: Epoch Mind Analysis

**Objective:** Verify Epoch Mind correctly analyzes ideas using Claude API

**Steps:**
```bash
# Test 1: Aligned idea (should get "go")
curl -X POST http://localhost:3001/api/epoch-mind/analyze-idea \
  -H "Content-Type: application/json" \
  -d '{
    "idea": "Build a TypeScript SDK for real-time data streaming with Apache Kafka",
    "context": "new-project"
  }'

# Test 2: Misaligned idea (should get "no-go")
curl -X POST http://localhost:3001/api/epoch-mind/analyze-idea \
  -H "Content-Type: application/json" \
  -d '{
    "idea": "Create a mobile game for iOS",
    "context": "new-project"
  }'

# Test 3: Decision oracle
curl -X POST http://localhost:3001/api/epoch-mind/decide \
  -H "Content-Type: application/json" \
  -d '{
    "question": "Should we use TypeScript or Python for this project?"
  }'
```

**Expected Results:**
- Aligned idea: `"decision": "go"` with alignment_score 70-100
- Misaligned idea: `"decision": "no-go"` with low alignment_score
- Decision oracle: Returns recommendation with reasoning
- All responses within 30 seconds

**Success Criteria:**
- ✅ Claude API connected and responding
- ✅ Aligned ideas get "go" decision
- ✅ Misaligned ideas get "no-go" decision
- ✅ Analysis latency <30 seconds
- ✅ Response format matches spec

---

## Test 4: Pipeline Orchestration

**Objective:** Verify complete idea → project → tasks flow

**Steps:**
```bash
# Test 1: Submit accepted idea
RESPONSE=$(curl -X POST http://localhost:3000/api/dashboard/ideas \
  -H "Content-Type: application/json" \
  -d '{
    "idea": "Build a real-time data visualization library for financial dashboards"
  }')

echo $RESPONSE
PROJECT_ID=$(echo $RESPONSE | jq -r '.project_id')

# Test 2: Verify project created
curl http://localhost:3000/api/dashboard/projects

# Test 3: Check project details
curl http://localhost:3000/api/dashboard/projects/$PROJECT_ID

# Test 4: Verify tasks generated
curl http://localhost:3000/api/dashboard/projects/$PROJECT_ID | jq '.tasks'

# Test 5: Check Gitea project (if repo created)
curl http://localhost:3010/api/v1/repos/search
```

**Expected Results:**
- Idea accepted with "go" decision
- Project created with name like "project-*"
- Status: "in-progress"
- Tasks generated (3-7 tasks)
- Each task has: title, description, status (pending), success_criteria
- Project visible in Gitea (optional for Phase 1)

**Success Criteria:**
- ✅ Project created within <1 minute
- ✅ Tasks auto-generated
- ✅ All task fields populated
- ✅ Pipeline latency <2 minutes total

---

## Test 5: Activity Feed & Real-Time Updates

**Objective:** Verify activity logging and WebSocket real-time updates

**Steps:**
```bash
# 1. Open dashboard in browser
# http://localhost:3000

# 2. Note current activity feed

# 3. Submit idea via form

# 4. Watch activity feed update in real-time

# 5. Verify WebSocket connected
# (Check browser console for "WebSocket connected")

# 6. Check activity via API
curl http://localhost:3000/api/dashboard/activity-feed | jq '.[0:5]'

# 7. Test polling fallback
# Disable WebSocket in browser dev tools, refresh, submit another idea
# Feed should still update via polling
```

**Expected Results:**
- Activity feed shows all actions
- Real-time updates <2 seconds for WebSocket
- Polling fallback works (every 5 seconds)
- Activity includes: actor, action, timestamp, resource type

**Success Criteria:**
- ✅ WebSocket connects successfully
- ✅ Activity appears <2 seconds
- ✅ Polling fallback works
- ✅ Complete audit trail visible

---

## Test 6: Declined Ideas

**Objective:** Verify system correctly rejects misaligned ideas

**Steps:**
```bash
# Submit a no-go idea
curl -X POST http://localhost:3000/api/dashboard/ideas \
  -H "Content-Type: application/json" \
  -d '{
    "idea": "Create a traditional enterprise CRM system requiring 1000+ hours of development"
  }'

# Verify response
# Should show: "decision": "no-go", "alignment_score": <40, no project created

# Verify no project in database
curl http://localhost:3000/api/dashboard/projects | jq '.[] | select(.status == "declined")'

# Verify activity logged
curl http://localhost:3000/api/dashboard/activity-feed | grep "declined"
```

**Expected Results:**
- Idea rejected with "no-go"
- Reasoning provided
- NO project created
- Activity logged as "Idea declined"

**Success Criteria:**
- ✅ No-go ideas rejected
- ✅ No projects created for declined ideas
- ✅ Reasoning provided to user
- ✅ Activity logged

---

## Test 7: Error Handling

**Objective:** Verify graceful degradation when services fail

**Steps:**
```bash
# Test 1: Claude API timeout simulation
# Wait 70 seconds without response - should timeout gracefully

# Test 2: Gitea down
docker-compose stop gitea
# Try submitting idea - should show error or retry

# Test 3: Recovery
docker-compose start gitea
# System should resume normal operation

# Test 4: Database connection loss
docker-compose stop postgres
# Services should show health check failures
# Activity logged

# Test 5: Recovery
docker-compose start postgres
# Services should recover automatically
```

**Expected Results:**
- Timeout errors handled gracefully
- User-friendly error messages
- System recovers after service restart
- No data loss
- Errors logged for debugging

**Success Criteria:**
- ✅ No crashes on service failures
- ✅ Graceful degradation
- ✅ Automatic recovery
- ✅ Audit trail maintained

---

## Test 8: Performance Benchmarks

**Objective:** Verify system meets performance targets

**Timing Test:**
```bash
# Measure end-to-end idea submission time
time curl -X POST http://localhost:3000/api/dashboard/ideas \
  -H "Content-Type: application/json" \
  -d '{
    "idea": "Build a high-performance message queue system"
  }'

# Expected breakdown:
# - Idea intake: <1 sec
# - Epoch Mind analysis: <30 sec
# - Project creation: <1 sec
# - Task generation: <30 sec
# Total: <2 minutes
```

**Expected Results:**
- Idea intake: <1 second
- Epoch Mind analysis: <30 seconds
- Project creation in Git: <1 second
- Task generation: <30 seconds
- Total pipeline: <2 minutes

**Success Criteria:**
- ✅ All latency targets met
- ✅ No timeouts
- ✅ Consistent performance

---

## Test 9: Multiple Concurrent Ideas

**Objective:** Verify system handles multiple ideas processing

**Steps:**
```bash
# Submit 3 ideas rapidly
for i in {1..3}; do
  curl -X POST http://localhost:3000/api/dashboard/ideas \
    -H "Content-Type: application/json" \
    -d "{
      \"idea\": \"Project idea $i - Build a distributed system for task scheduling\"
    }" &
done

wait

# Verify all projects created
curl http://localhost:3000/api/dashboard/projects | jq '.[] | .name'

# Verify no conflicts or lost data
curl http://localhost:3000/api/dashboard/projects | jq 'length'
# Should be 3 (or more if previous tests created projects)
```

**Expected Results:**
- All 3 ideas processed
- All projects created
- No data conflicts
- All activity logged

**Success Criteria:**
- ✅ Handles concurrent requests
- ✅ No race conditions
- ✅ Complete audit trail
- ✅ All projects valid

---

## Test 10: Data Persistence

**Objective:** Verify data survives service restart

**Steps:**
```bash
# 1. Create a project
curl -X POST http://localhost:3000/api/dashboard/ideas \
  -H "Content-Type: application/json" \
  -d '{
    "idea": "Build a persistence testing system"
  }'

# 2. Record project ID
PROJECT_ID=$(curl http://localhost:3000/api/dashboard/projects | jq -r '.[0].id')

# 3. Stop and restart services
docker-compose restart

# 4. Wait for startup
sleep 10

# 5. Verify project still exists
curl http://localhost:3000/api/dashboard/projects | jq ".[] | select(.id == \"$PROJECT_ID\")"

# 6. Verify activity log preserved
curl http://localhost:3000/api/dashboard/activity-feed | grep "persistence"
```

**Expected Results:**
- Project persists after restart
- Activity log preserved
- No data loss
- Same project ID

**Success Criteria:**
- ✅ Data persistence working
- ✅ No data loss on restart
- ✅ Full audit trail maintained

---

## Test 11: Dashboard UI

**Objective:** Verify dashboard works as designed

**Steps:**
1. Open `http://localhost:3000` in browser
2. Verify page loads (Project Epoch banner visible)
3. Verify idea form displays
4. Submit idea using form
5. Verify result shows decision + alignment score
6. Verify projects list updates
7. Verify activity feed shows actions
8. Verify WebSocket connection indicator (should show "✅ Connected")
9. Verify system status shows healthy services

**Expected Results:**
- Dashboard loads without errors
- Dark theme (slate colors)
- Form submits successfully
- Immediate feedback on analysis
- Projects displayed with progress bars
- Activity feed in real-time
- WebSocket connected indicator shows status

**Success Criteria:**
- ✅ UI loads and renders correctly
- ✅ Form works
- ✅ Real-time updates visible
- ✅ Professional appearance
- ✅ No JavaScript errors

---

## Test 12: Gitea Integration (Optional)

**Objective:** Verify projects created in Gitea correctly

**Steps:**
```bash
# 1. Submit an idea to create project
curl -X POST http://localhost:3000/api/dashboard/ideas \
  -H "Content-Type: application/json" \
  -d '{"idea": "Build Gitea integration test"}'

# 2. Access Gitea UI
# Open http://localhost:3010

# 3. Verify project appears in repo list
# (May require admin login first)

# 4. Check via API
curl http://localhost:3010/api/v1/repos/search \
  -H "Authorization: token $(echo $GITEA_ADMIN_TOKEN)"
```

**Expected Results:**
- Project repository created in Gitea
- Proper structure (tasks/, results/, audit/ folders)
- Immutable main branch
- Complete git history

**Success Criteria:**
- ✅ Projects created in Gitea
- ✅ Proper repository structure
- ✅ Git history preserved

---

## Phase 1 Sign-Off Criteria

**All of the following must be true:**

✅ System Startup
- Docker Compose starts all services correctly
- All health checks pass
- No startup errors

✅ Core Pipeline
- Ideas can be submitted
- Epoch Mind analyzes within 30 seconds
- Projects created for approved ideas
- Tasks auto-generated
- Rejected ideas don't create projects

✅ Real-Time Monitoring
- Activity feed updates <2 seconds (WebSocket)
- Project status visible
- Progress tracking works
- Complete audit trail visible

✅ Performance
- Idea → Project created: <2 minutes
- Epoch Mind analysis: <30 seconds
- No timeouts
- Consistent performance

✅ Error Handling
- Service failures handled gracefully
- Automatic recovery works
- No data loss
- Errors logged

✅ Data Persistence
- Data survives service restart
- Audit trail maintained
- No data corruption

✅ UI/UX
- Dashboard loads correctly
- Form works
- Real-time updates visible
- Professional appearance

---

## Measurements & Metrics

Track these metrics during validation:

| Metric | Target | Phase 1 Actual |
|--------|--------|---|
| Idea Intake Latency | <1 sec | __ |
| Epoch Mind Analysis | <30 sec | __ |
| Project Creation | <1 sec | __ |
| Task Generation | <30 sec | __ |
| Total Pipeline | <2 min | __ |
| WebSocket Latency | <2 sec | __ |
| System Startup | <60 sec | __ |
| Dashboard Uptime | 99.9% | __ |
| Idea Acceptance Rate | N/A | __%  |
| Avg Alignment Score | >80% | __% |

---

## Sign-Off

**Validation Date:** _________________

**Tester:** _________________

**All tests passed:** ☐ YES  ☐ NO (note issues below)

**Issues Found:**
```
(List any issues discovered during validation)
```

**Comments:**
```
(Any observations about Phase 1 functionality)
```

**Recommendation:**
- ☐ Phase 1 APPROVED - Proceed to Phase 2
- ☐ Phase 1 APPROVED WITH NOTES - Proceed to Phase 2 with notes
- ☐ Phase 1 NEEDS FIXES - Address issues before Phase 2

---

## Important Notes for Phase 1

1. **No Agent Execution:** Phase 1 does NOT include actual agent execution. Tasks are generated and waiting for Phase 2 agent framework.

2. **Time to Product:** Phase 1 TTP is <2 minutes (setup only). Real TTP comes in Phase 3+ after agents execute work.

3. **No Deadline Pressure:** System runs 24/7. Work happens autonomously with no time rush. Quality > speed.

4. **Proper Deliverables:** When agents execute (Phase 3+), they create technical PRDs/PRs with complete documentation.

5. **Autonomous Operation:** Phase 1 is the foundation. Full autonomy achieved in Phase 2-3.

---

## Next Steps After Phase 1 Validation

Upon successful Phase 1 validation:

1. **Phase 2 Planning:** Design agent orchestration framework
2. **Phase 2 Build:** Main Monitoring AI + agent framework + Review AI
3. **Phase 3 Design:** Specialized agent implementations
4. **Phase 3 Build:** Dev, Design, Test, Docs, Research agents
5. **Ongoing:** Phases 4-5 for quality/publishing and learning loops

---

**Phase 1 Complete. Ready for validation testing.**
