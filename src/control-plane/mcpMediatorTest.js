/**
 * MCP Mediator Test - Demonstrates transparent interception of Adion → Model → Adion flow
 * 
 * Task: "Send hi to Pranav"
 * 
 * This test shows:
 * 1. What Adion sends to the model
 * 2. How the model processes it
 * 3. What the model responds with
 * 4. How Adion executes the response
 * 5. Complete transparency through logging
 */

const { mcpMediator } = require('./mcpMediator');

class MCPMediatorTest {
  constructor() {
    this.taskDescription = 'Send hi to Pranav';
    this.results = [];
  }

  /**
   * Simulate what Adion would ask the model for "send hi to pranav"
   */
  async runTest() {
    console.log('\n' + '╔' + '═'.repeat(78) + '╗');
    console.log('║' + ' '.repeat(15) + 'MCP MEDIATOR TEST: Send Hi to Pranav' + ' '.repeat(27) + '║');
    console.log('╚' + '═'.repeat(78) + '╝\n');

    // === STEP 1: Adion receives user task ===
    console.log('[STEP 1] User Task Received by Adion\n');
    const userTask = 'Send hi to Pranav';
    console.log(`📌 Task: "${userTask}"\n`);

    // === STEP 2: Adion prepares request for model ===
    console.log('[STEP 2] Adion Prepares Request for Model\n');
    const adionRequest = {
      taskDescription: userTask,
      prompt: `I need to send a message to Pranav. The message is: "hi"
Please understand what I'm asking and provide:
1. The recipient (Pranav)
2. The message content (hi)
3. The action to take (send message)
4. How to execute this`,
      messages: [
        {
          role: 'system',
          content: 'You are Adion, an AI browser assistant. Help execute user tasks.'
        },
        {
          role: 'user',
          content: `Task: Send hi to Pranav
Please analyze this task and provide:
- What action is needed
- Who is the recipient
- What is the message
- How should this be executed`
        }
      ],
      model: 'groq/llama-3-70b',
      temperature: 0.3,
      maxTokens: 1024
    };

    console.log(`📤 Request Details:`);
    console.log(`   - Recipient: Pranav`);
    console.log(`   - Message: hi`);
    console.log(`   - Model: ${adionRequest.model}`);
    console.log(`   - Prompt Length: ${adionRequest.prompt.length} chars\n`);

    // === STEP 3: MCP Mediator intercepts and logs the request ===
    console.log('[STEP 3] MCP Mediator Intercepts Request\n');
    const requestLog = mcpMediator.logOutgoingRequest(
      adionRequest.taskDescription,
      {
        prompt: adionRequest.prompt,
        messages: adionRequest.messages,
        model: adionRequest.model,
        temperature: adionRequest.temperature,
        maxTokens: adionRequest.maxTokens
      },
      {
        source: 'agentRuntime',
        priority: 'normal',
        interceptedBy: 'mcpMediator',
        taskId: 'task-send-hi-pranav-001'
      }
    );
    this.results.push({ step: 'request_logged', data: requestLog });

    // === STEP 4: Simulate Model Processing ===
    console.log('[STEP 4] Model Processes Request (Simulated)\n');
    const startTime = Date.now();
    
    // Simulate model response
    const modelResponse = {
      content: `I understand your task:

ANALYSIS:
- Action: Send a text message
- Recipient: Pranav
- Message Content: "hi"
- Method: Use the messaging interface

EXECUTION PLAN:
1. Identify Pranav in contacts/chat history
2. Open conversation with Pranav
3. Type message: "hi"
4. Send message

The message "hi" is a simple greeting. It will be delivered to Pranav via the messaging system.`,
      text: `To send "hi" to Pranav, I need to:
1. Find Pranav in the contact list
2. Open the chat/messaging interface
3. Type "hi" in the message box
4. Click send button

This is a simple text message delivery task.`,
      model: 'groq/llama-3-70b',
      tokens: {
        input: 85,
        output: 142
      },
      finish_reason: 'stop'
    };

    // Simulate latency
    const latency = Math.random() * 2000 + 500; // 500-2500ms
    await new Promise(resolve => setTimeout(resolve, latency));
    const actualLatency = Date.now() - startTime;

    console.log(`🤖 Model Processing Complete\n`);
    console.log(`⏱️  Latency: ${actualLatency}ms\n`);

    // === STEP 5: MCP Mediator intercepts and logs response ===
    console.log('[STEP 5] MCP Mediator Intercepts Response\n');
    const responseLog = mcpMediator.logIncomingResponse(
      modelResponse,
      1,
      {
        provider: 'groq',
        latency_ms: actualLatency,
        success: true,
        interceptedBy: 'mcpMediator'
      }
    );
    this.results.push({ step: 'response_logged', data: responseLog });

    // === STEP 6: Adion parses model response ===
    console.log('[STEP 6] Adion Parses Model Response\n');
    const parsedResponse = {
      action: 'send_message',
      recipient: 'Pranav',
      messageContent: 'hi',
      method: 'messaging_interface',
      executionSteps: [
        'Find Pranav in contacts',
        'Open chat with Pranav',
        'Type message',
        'Click send'
      ]
    };

    console.log(`✓ Response Parsed:`);
    console.log(`  Action: ${parsedResponse.action}`);
    console.log(`  Recipient: ${parsedResponse.recipient}`);
    console.log(`  Message: "${parsedResponse.messageContent}"`);
    console.log(`  Method: ${parsedResponse.method}\n`);

    // === STEP 7: MCP Mediator logs Adion's action ===
    console.log('[STEP 7] MCP Mediator Logs Adion Action\n');
    const actionLog = mcpMediator.logAdionAction(
      'EXECUTE: Send Message to Pranav',
      {
        recipient: parsedResponse.recipient,
        message: parsedResponse.messageContent,
        method: parsedResponse.method,
        steps: parsedResponse.executionSteps,
        status: 'in_progress'
      },
      1
    );
    this.results.push({ step: 'action_logged', data: actionLog });

    // === STEP 8: Simulate message execution ===
    console.log('[STEP 8] Adion Executes Action\n');
    await new Promise(resolve => setTimeout(resolve, 300));
    
    console.log(`✓ Finding Pranav in contacts...`);
    await new Promise(resolve => setTimeout(resolve, 200));
    
    console.log(`✓ Opening chat with Pranav...`);
    await new Promise(resolve => setTimeout(resolve, 200));
    
    console.log(`✓ Typing message: "hi"...`);
    await new Promise(resolve => setTimeout(resolve, 200));
    
    console.log(`✓ Sending message...`);
    await new Promise(resolve => setTimeout(resolve, 200));
    
    console.log(`\n✓ Message successfully sent to Pranav!\n`);

    // === STEP 9: Final execution log ===
    console.log('[STEP 9] MCP Mediator Logs Execution Complete\n');
    const executionLog = mcpMediator.logAdionAction(
      'EXECUTION_COMPLETE: Message Sent',
      {
        recipient: 'Pranav',
        message: 'hi',
        status: 'completed',
        timestamp: new Date().toISOString(),
        confirmationMessage: 'Message successfully delivered to Pranav'
      },
      1
    );
    this.results.push({ step: 'execution_complete', data: executionLog });

    // === Generate readable log ===
    console.log('[STEP 10] Generating Readable Log\n');
    const logFile = mcpMediator.exportReadableLog();
    console.log(`📄 Readable log saved to: ${logFile}\n`);

    // === Display summary ===
    console.log('[SUMMARY]\n');
    const summary = mcpMediator.getConversationSummary();
    console.log('╔' + '═'.repeat(78) + '╗');
    console.log('║ MCP MEDIATOR TEST SUMMARY' + ' '.repeat(53) + '║');
    console.log('╠' + '═'.repeat(78) + '╣');
    console.log(`║ Total Requests: ${summary.totalRequests} | Responses: ${summary.totalResponses} | Actions: ${summary.totalActions}`.padEnd(79) + '║');
    console.log(`║ Success Rate: ${((summary.successfulResponses / summary.totalResponses * 100) || 0).toFixed(1)}% | Avg Latency: ${summary.averageLatency.toFixed(2)}ms`.padEnd(79) + '║');
    console.log(`║ Total Tokens Used: ${summary.totalTokensUsed}`.padEnd(79) + '║');
    console.log('╠' + '═'.repeat(78) + '╣');
    console.log('║ FLOW COMPLETE' + ' '.repeat(65) + '║');
    console.log('║                                                                              ║');
    console.log('║ User Request → Adion Prepares → Model Processes → Adion Executes → Done' + ' '.repeat(7) + '║');
    console.log('║                 ↓                      ↓                                       ║');
    console.log('║           [MCP MEDIATOR LOGGED] [MCP MEDIATOR LOGGED]                        ║');
    console.log('║                                                                              ║');
    console.log('╚' + '═'.repeat(78) + '╝\n');

    return {
      taskDescription: this.taskDescription,
      status: 'completed',
      results: this.results,
      summary,
      logFile
    };
  }

  /**
   * Display full JSON conversation history
   */
  displayConversationHistory() {
    console.log('\n' + '═'.repeat(80));
    console.log('FULL CONVERSATION HISTORY (JSON)');
    console.log('═'.repeat(80) + '\n');
    
    const history = mcpMediator.getConversationHistory();
    console.log(JSON.stringify(history, null, 2));
  }
}

// Run the test
async function main() {
  const test = new MCPMediatorTest();
  const result = await test.runTest();
  
  console.log('\n' + '═'.repeat(80));
  console.log('TEST EXECUTION RESULT');
  console.log('═'.repeat(80));
  console.log(JSON.stringify(result, null, 2));
  
  // Also display readable history
  test.displayConversationHistory();
}

// Export for use
module.exports = { MCPMediatorTest };

// Run if executed directly
if (require.main === module) {
  main().catch(console.error);
}
