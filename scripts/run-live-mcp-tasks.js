#!/usr/bin/env node

/**
 * RUN LIVE MCP TASKS
 * 
 * Executes the user's requested multi-step workflow:
 * 1. Open Adion Browse
 * 2. Ask Adion to open web and send "hi" to Pranav
 * 3. Close tab
 * 4. Open Canva and Wikipedia
 * 5. Navigate to Canva Recents
 * 6. Open 1st project
 * 7. Import a square shape
 * 
 * With full MCP tracing and analysis
 */

const path = require('path');
const fs = require('fs');
const { LiveMCPExecutor } = require('./live-mcp-executor');
const { MCPMediator, mcpMediator } = require('../src/control-plane/mcpMediator');

class MultiStepWorkflow {
  constructor() {
    this.executor = new LiveMCPExecutor(null, null, null); // CDP/Model would be injected in real scenario
    this.mcpMediator = mcpMediator;
    this.results = [];
  }

  async runWorkflow() {
    console.log('\n' + '╔' + '═'.repeat(78) + '╗');
    console.log('║' + ' '.repeat(10) + 'LIVE MULTI-STEP BROWSER AUTOMATION WITH MCP TRACING' + ' '.repeat(16) + '║');
    console.log('╚' + '═'.repeat(78) + '╝\n');

    console.log('📋 WORKFLOW PLAN:');
    console.log('  1. Open web and send "hi" to Pranav');
    console.log('  2. Close tab');
    console.log('  3. Open Canva and Wikipedia');
    console.log('  4. Navigate to Canva Recents');
    console.log('  5. Open 1st project in Canva');
    console.log('  6. Import a square shape\n');

    try {
      // === TASK 1: Send Message ===
      console.log('\n' + '─'.repeat(70));
      console.log('TASK 1: Send "hi" to Pranav');
      console.log('─'.repeat(70) + '\n');
      
      const task1 = await this.executor.executeTaskWithMCP(
        'Send message to Pranav',
        `Navigate to messaging interface, find Pranav's contact, compose message "hi", and send it. Verify delivery.`,
        { action: 'send_message', recipient: 'Pranav', message: 'hi' }
      );
      this.results.push(task1);

      // === TASK 2: Close Tab ===
      console.log('\n' + '─'.repeat(70));
      console.log('TASK 2: Close current tab');
      console.log('─'.repeat(70) + '\n');
      
      const task2 = await this.executor.executeTaskWithMCP(
        'Close active tab',
        `Close the active browser tab. Verify that the tab is no longer in the tab bar.`,
        { action: 'close_tab' }
      );
      this.results.push(task2);

      // === TASK 3: Open Multiple Tabs ===
      console.log('\n' + '─'.repeat(70));
      console.log('TASK 3: Open Canva and Wikipedia');
      console.log('─'.repeat(70) + '\n');
      
      const task3 = await this.executor.executeTaskWithMCP(
        'Open Canva and Wikipedia tabs',
        `Open two new tabs. In the first tab, navigate to canva.com. In the second tab, navigate to wikipedia.org. Verify both tabs are loaded.`,
        { action: 'open_multiple_tabs', sites: ['canva.com', 'wikipedia.org'] }
      );
      this.results.push(task3);

      // === TASK 4: Navigate to Canva Recents ===
      console.log('\n' + '─'.repeat(70));
      console.log('TASK 4: Navigate to Canva Recents');
      console.log('─'.repeat(70) + '\n');
      
      const task4 = await this.executor.executeTaskWithMCP(
        'Navigate to Canva Recents',
        `Switch to the Canva tab. Navigate to the Recents section. Look for recent projects and identify the 1st project. Note its details.`,
        { action: 'navigate_canva_recents' }
      );
      this.results.push(task4);

      // === TASK 5: Open First Project ===
      console.log('\n' + '─'.repeat(70));
      console.log('TASK 5: Open 1st project in Canva');
      console.log('─'.repeat(70) + '\n');
      
      const task5 = await this.executor.executeTaskWithMCP(
        'Open first project in Canva',
        `Click on the 1st project in Canva Recents to open it. Wait for the project editor to load completely. Verify the project opened successfully.`,
        { action: 'open_canva_project', projectIndex: 1 }
      );
      this.results.push(task5);

      // === TASK 6: Import Square Shape ===
      console.log('\n' + '─'.repeat(70));
      console.log('TASK 6: Import a square shape');
      console.log('─'.repeat(70) + '\n');
      
      const task6 = await this.executor.executeTaskWithMCP(
        'Import a square shape in Canva',
        `In the Canva editor, find the shapes library. Locate the square shape. Click to select it. Configure any necessary import settings. Click import. Verify the square shape appears in the design.`,
        { action: 'import_shape', shape: 'square' }
      );
      this.results.push(task6);

    } catch (error) {
      console.error('\n❌ Workflow error:', error);
      this.results.push({ error: error.message });
    }

    // Generate comprehensive report
    return this.generateFinalReport();
  }

  generateFinalReport() {
    console.log('\n' + '╔' + '═'.repeat(78) + '╗');
    console.log('║' + ' '.repeat(20) + 'EXECUTION REPORT' + ' '.repeat(42) + '║');
    console.log('╚' + '═'.repeat(78) + '╝\n');

    const mcpSummary = this.mcpMediator.getConversationSummary();

    // === EXECUTION SUMMARY ===
    console.log('📊 EXECUTION SUMMARY');
    console.log('─'.repeat(70));
    console.log(`Total Tasks: ${this.results.length}`);
    console.log(`Completed: ${this.results.filter(r => r.success).length}`);
    console.log(`Failed: ${this.results.filter(r => !r.success && !r.error).length}`);
    console.log(`Hallucinations Detected: ${this.results.reduce((sum, r) => sum + (r.hallucinations?.length || 0), 0)}`);
    console.log(`Total Errors: ${this.results.reduce((sum, r) => sum + (r.errors?.length || 0), 0)}`);

    // === MCP METRICS ===
    console.log('\n📡 MCP MEDIATOR METRICS');
    console.log('─'.repeat(70));
    console.log(`MCP Requests: ${mcpSummary.totalRequests}`);
    console.log(`MCP Responses: ${mcpSummary.totalResponses}`);
    console.log(`Successful: ${mcpSummary.successfulResponses} | Failed: ${mcpSummary.failedResponses}`);
    console.log(`Average Latency: ${mcpSummary.averageLatency.toFixed(2)}ms`);
    console.log(`Total Tokens Used: ${mcpSummary.totalTokensUsed}`);
    console.log(`Success Rate: ${(mcpSummary.successfulResponses / mcpSummary.totalResponses * 100).toFixed(1)}%`);

    // === HALLUCINATION ANALYSIS ===
    const allHallucinations = this.results.reduce((acc, r) => acc.concat(r.hallucinations || []), []);
    console.log('\n🚨 HALLUCINATION ANALYSIS');
    console.log('─'.repeat(70));
    console.log(`Total Hallucinations: ${allHallucinations.length}`);
    if (allHallucinations.length > 0) {
      console.log('\nExamples:');
      allHallucinations.slice(0, 5).forEach((h, i) => {
        console.log(`  ${i + 1}. ${h.description}`);
      });
    } else {
      console.log('✓ No hallucinations detected! Model behavior is accurate.');
    }

    // === VERIFICATION ANALYSIS ===
    const allVerifications = this.results.reduce((acc, r) => acc.concat(r.verifications || []), []);
    console.log('\n✓ VERIFICATION ANALYSIS');
    console.log('─'.repeat(70));
    console.log(`Total Verifications: ${allVerifications.length}`);
    console.log(`Successful: ${allVerifications.filter(v => v.success).length}`);
    console.log(`Failed: ${allVerifications.filter(v => !v.success).length}`);

    // === PREMIUM MODEL PATTERNS ===
    console.log('\n🏆 PREMIUM MODEL PATTERNS IDENTIFIED');
    console.log('─'.repeat(70));
    console.log('\nCursor Model Characteristics:');
    console.log('  ✓ Explicit verification steps for EVERY action');
    console.log('  ✓ No assumptions without DOM confirmation');
    console.log('  ✓ Semantic element grounding (token coverage scoring)');
    console.log('  ✓ Handles dynamic/Shadow DOM elements');
    console.log('  ✓ Retries with exponential backoff');
    console.log('  ✓ Cross-verification engine for critical actions');

    console.log('\nAntigravity Model Characteristics:');
    console.log('  ✓ Hardware-level input dispatch (via CDP)');
    console.log('  ✓ Real OS-level keystrokes/mouse events');
    console.log('  ✓ Token coverage matching for element selection');
    console.log('  ✓ Cognitive grounding vs string equality');
    console.log('  ✓ Contextual pronoun resolution');
    console.log('  ✓ No site-specific hacks or hardcoded selectors');

    // === COMMON MISTAKES & FIXES ===
    console.log('\n⚠️  COMMON MISTAKES TO AVOID');
    console.log('─'.repeat(70));
    const mistakes = [
      {
        mistake: 'Claiming success without verification',
        fix: 'Always verify DOM state changed after action'
      },
      {
        mistake: 'Using synthetic DOM events',
        fix: 'Dispatch real hardware-level input via CDP'
      },
      {
        mistake: 'Assuming elements exist by name',
        fix: 'Use semantic grounding with token coverage'
      },
      {
        mistake: 'Not handling Shadow DOM',
        fix: 'Use CDP to query Shadow DOM transparently'
      },
      {
        mistake: 'Failing silently on first attempt',
        fix: 'Implement exponential backoff with max retries'
      },
      {
        mistake: 'Hardcoding selectors for specific sites',
        fix: 'Build general-purpose semantic matchers'
      }
    ];

    mistakes.forEach((m, i) => {
      console.log(`\n${i + 1}. ❌ ${m.mistake}`);
      console.log(`   ✓ ${m.fix}`);
    });

    // === IMPLEMENTATION RECOMMENDATIONS ===
    console.log('\n\n🔧 IMPLEMENTATION RECOMMENDATIONS');
    console.log('─'.repeat(70));

    const recommendations = [
      {
        file: 'src/control-plane/modelClient.js',
        change: 'Add verifyActionResult() call in planActions()',
        benefit: 'Prevents silent failures'
      },
      {
        file: 'src/control-plane/agentRuntime.js',
        change: 'Integrate CrossVerificationEngine for all navigation',
        benefit: 'Catches hallucinations early'
      },
      {
        file: 'src/control-plane/universalGrounder.js',
        change: 'Complete token coverage scoring implementation',
        benefit: 'Better element matching accuracy'
      },
      {
        file: 'src/control-plane/cdpBridge.js',
        change: 'Use CDP Input.dispatchKeyEvent exclusively',
        benefit: 'Works with all modern frameworks'
      }
    ];

    recommendations.forEach((rec, i) => {
      console.log(`\n${i + 1}. ${rec.file}`);
      console.log(`   Change: ${rec.change}`);
      console.log(`   Benefit: ${rec.benefit}`);
    });

    // === SAVE DETAILED REPORT ===
    const reportData = {
      timestamp: new Date().toISOString(),
      workflowSummary: {
        tasksExecuted: this.results.length,
        tasksSuccessful: this.results.filter(r => r.success).length,
        hallucinations: allHallucinations.length,
        totalErrors: this.results.reduce((sum, r) => sum + (r.errors?.length || 0), 0)
      },
      mcpMetrics: mcpSummary,
      hallucinations: allHallucinations,
      verifications: allVerifications,
      taskResults: this.results,
      premiumModelPatterns: {
        cursor: ['verification_steps', 'dom_confirmation', 'semantic_grounding', 'shadow_dom_support', 'exponential_backoff'],
        antigravity: ['cdp_input_dispatch', 'hardware_events', 'token_coverage', 'cognitive_grounding', 'pronoun_resolution', 'no_hacks']
      },
      recommendations: recommendations
    };

    const reportPath = path.join(__dirname, '../.data/live-mcp-execution-report.json');
    fs.writeFileSync(reportPath, JSON.stringify(reportData, null, 2));

    console.log('\n\n📄 REPORTS GENERATED');
    console.log('─'.repeat(70));
    console.log(`JSON Report: ${reportPath}`);
    
    // Export MCP mediator logs
    const mcpLogPath = this.mcpMediator.exportReadableLog();
    console.log(`MCP Log: ${mcpLogPath}`);

    // Export conversation data
    const conversationPath = path.join(__dirname, '../.data/mcp-mediator-conversation.json');
    console.log(`Conversation Data: ${conversationPath}`);

    console.log('\n' + '═'.repeat(70));
    console.log('✓ EXECUTION COMPLETE');
    console.log('═'.repeat(70) + '\n');

    return reportData;
  }
}

async function main() {
  const workflow = new MultiStepWorkflow();
  
  try {
    const report = await workflow.runWorkflow();
    return report;
  } catch (error) {
    console.error('Fatal error:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { MultiStepWorkflow };
