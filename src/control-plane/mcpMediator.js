/**
 * MCP Mediator - Intercepts and logs all communication between Adion and the Model
 * Purpose: Transparency, debugging, and understanding the full request/response flow
 * 
 * Flow:
 * User Task → Adion Runtime → MCP Mediator (LOG) → Model Provider → 
 * Model Response → MCP Mediator (LOG) → Adion Runtime → User
 */

const fs = require('fs');
const path = require('path');

class MCPMediator {
  constructor() {
    this.logDir = path.join(__dirname, '../../.data');
    this.conversationLog = [];
    this.requestCount = 0;
    this.ensureLogDir();
  }

  ensureLogDir() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  /**
   * Log an incoming request from Adion to Model
   */
  logOutgoingRequest(taskDescription, requestPayload, metadata = {}) {
    this.requestCount++;
    const timestamp = new Date().toISOString();
    
    const logEntry = {
      sequence: this.requestCount,
      direction: 'ADION → MODEL',
      timestamp,
      type: 'REQUEST',
      task: taskDescription,
      payload: {
        prompt: requestPayload.prompt || '',
        messages: requestPayload.messages || [],
        model: requestPayload.model || 'unknown',
        temperature: requestPayload.temperature || 0.7,
        maxTokens: requestPayload.maxTokens || 2000,
      },
      metadata: {
        source: metadata.source || 'agentRuntime',
        priority: metadata.priority || 'normal',
        ...metadata
      }
    };

    this.conversationLog.push(logEntry);
    console.log('\n' + '='.repeat(80));
    console.log(`[MCP MEDIATOR] REQUEST #${this.requestCount}`);
    console.log('='.repeat(80));
    console.log(`⏰ Time: ${timestamp}`);
    console.log(`📋 Task: ${taskDescription}`);
    console.log(`🎯 Model: ${logEntry.payload.model}`);
    console.log(`💬 Prompt:\n${logEntry.payload.prompt.substring(0, 200)}${logEntry.payload.prompt.length > 200 ? '...' : ''}`);
    console.log(`📊 Config: Temp=${logEntry.payload.temperature}, MaxTokens=${logEntry.payload.maxTokens}`);
    console.log('='.repeat(80) + '\n');

    this.saveLog();
    return logEntry;
  }

  /**
   * Log an incoming response from Model
   */
  logIncomingResponse(modelResponse, requestSequence, metadata = {}) {
    const timestamp = new Date().toISOString();
    
    const logEntry = {
      sequence: requestSequence,
      direction: 'MODEL → ADION',
      timestamp,
      type: 'RESPONSE',
      response: {
        content: modelResponse.content || modelResponse.text || '',
        tokens: modelResponse.tokens || { input: 0, output: 0 },
        model: modelResponse.model || 'unknown',
        finish_reason: modelResponse.finish_reason || 'unknown',
        latency_ms: metadata.latency_ms || 0,
      },
      metadata: {
        provider: metadata.provider || 'unknown',
        success: metadata.success !== false,
        error: metadata.error || null,
        ...metadata
      }
    };

    this.conversationLog.push(logEntry);
    console.log('\n' + '='.repeat(80));
    console.log(`[MCP MEDIATOR] RESPONSE #${requestSequence}`);
    console.log('='.repeat(80));
    console.log(`⏰ Time: ${timestamp}`);
    console.log(`⚡ Latency: ${logEntry.response.latency_ms}ms`);
    console.log(`🤖 Provider: ${logEntry.metadata.provider}`);
    console.log(`📝 Response Content:\n${logEntry.response.content.substring(0, 300)}${logEntry.response.content.length > 300 ? '...' : ''}`);
    console.log(`📊 Tokens Used: Input=${logEntry.response.tokens.input}, Output=${logEntry.response.tokens.output}`);
    console.log(`✓ Status: ${logEntry.metadata.success ? 'SUCCESS' : 'FAILED'}`);
    if (logEntry.metadata.error) {
      console.log(`❌ Error: ${logEntry.metadata.error}`);
    }
    console.log('='.repeat(80) + '\n');

    this.saveLog();
    return logEntry;
  }

  /**
   * Log action taken by Adion after receiving model response
   */
  logAdionAction(action, details, requestSequence) {
    const timestamp = new Date().toISOString();
    
    const logEntry = {
      sequence: requestSequence,
      direction: 'ADION ACTION',
      timestamp,
      type: 'ACTION',
      action,
      details
    };

    this.conversationLog.push(logEntry);
    console.log('\n' + '='.repeat(80));
    console.log(`[MCP MEDIATOR] ADION ACTION #${requestSequence}`);
    console.log('='.repeat(80));
    console.log(`⏰ Time: ${timestamp}`);
    console.log(`🎬 Action: ${action}`);
    console.log(`📝 Details:`, JSON.stringify(details, null, 2));
    console.log('='.repeat(80) + '\n');

    this.saveLog();
    return logEntry;
  }

  /**
   * Create a wrapper around model client for transparent interception
   */
  createModelClientWrapper(originalModelClient) {
    const self = this;
    
    return {
      ...originalModelClient,
      
      async chat(messages, options = {}) {
        const requestId = self.requestCount + 1;
        const startTime = Date.now();
        
        // Log outgoing request
        const prompt = messages[messages.length - 1]?.content || '';
        self.logOutgoingRequest(
          options.taskDescription || 'Model Query',
          {
            prompt,
            messages,
            model: options.model || 'default',
            temperature: options.temperature || 0.7,
            maxTokens: options.maxTokens || 2000
          },
          {
            source: 'agentRuntime',
            priority: options.priority || 'normal',
            messageCount: messages.length
          }
        );

        try {
          // Call original model client
          const response = await originalModelClient.chat(messages, options);
          const latency = Date.now() - startTime;

          // Log incoming response
          self.logIncomingResponse(
            response,
            requestId,
            {
              provider: options.provider || 'unknown',
              latency_ms: latency,
              success: true
            }
          );

          return response;
        } catch (error) {
          const latency = Date.now() - startTime;

          // Log error response
          self.logIncomingResponse(
            { content: '', model: options.model },
            requestId,
            {
              provider: options.provider || 'unknown',
              latency_ms: latency,
              success: false,
              error: error.message
            }
          );

          throw error;
        }
      }
    };
  }

  /**
   * Get full conversation history
   */
  getConversationHistory() {
    return this.conversationLog;
  }

  /**
   * Get conversation summary
   */
  getConversationSummary() {
    const requests = this.conversationLog.filter(e => e.type === 'REQUEST');
    const responses = this.conversationLog.filter(e => e.type === 'RESPONSE');
    const actions = this.conversationLog.filter(e => e.type === 'ACTION');

    return {
      totalRequests: requests.length,
      totalResponses: responses.length,
      totalActions: actions.length,
      successfulResponses: responses.filter(r => r.metadata.success).length,
      failedResponses: responses.filter(r => !r.metadata.success).length,
      averageLatency: responses.length > 0 
        ? responses.reduce((sum, r) => sum + (r.response.latency_ms || 0), 0) / responses.length
        : 0,
      totalTokensUsed: responses.reduce((sum, r) => sum + (r.response.tokens.input || 0) + (r.response.tokens.output || 0), 0)
    };
  }

  /**
   * Save conversation log to file
   */
  saveLog() {
    const logFile = path.join(this.logDir, 'mcp-mediator-conversation.json');
    const summary = this.getConversationSummary();
    
    const output = {
      timestamp: new Date().toISOString(),
      summary,
      fullConversation: this.conversationLog
    };

    fs.writeFileSync(logFile, JSON.stringify(output, null, 2));
  }

  /**
   * Export human-readable log
   */
  exportReadableLog() {
    const logFile = path.join(this.logDir, 'mcp-mediator-readable.txt');
    let output = '';

    output += '╔' + '═'.repeat(78) + '╗\n';
    output += '║' + ' '.repeat(20) + 'MCP MEDIATOR CONVERSATION LOG' + ' '.repeat(31) + '║\n';
    output += '╚' + '═'.repeat(78) + '╝\n\n';

    for (const entry of this.conversationLog) {
      if (entry.type === 'REQUEST') {
        output += `\n[REQUEST #${entry.sequence}] ${entry.timestamp}\n`;
        output += `─── ADION → MODEL ───\n`;
        output += `Task: ${entry.task}\n`;
        output += `Model: ${entry.payload.model}\n`;
        output += `Prompt:\n${entry.payload.prompt}\n`;
        output += `─────────────────────\n`;
      } 
      else if (entry.type === 'RESPONSE') {
        output += `\n[RESPONSE #${entry.sequence}] ${entry.timestamp}\n`;
        output += `─── MODEL → ADION ───\n`;
        output += `Latency: ${entry.response.latency_ms}ms\n`;
        output += `Provider: ${entry.metadata.provider}\n`;
        output += `Status: ${entry.metadata.success ? '✓ SUCCESS' : '✗ FAILED'}\n`;
        output += `Response:\n${entry.response.content}\n`;
        output += `─────────────────────\n`;
      }
      else if (entry.type === 'ACTION') {
        output += `\n[ACTION #${entry.sequence}] ${entry.timestamp}\n`;
        output += `─── ADION EXECUTING ───\n`;
        output += `Action: ${entry.action}\n`;
        output += `Details: ${JSON.stringify(entry.details, null, 2)}\n`;
        output += `─────────────────────\n`;
      }
    }

    output += '\n' + '═'.repeat(80) + '\n';
    output += 'SUMMARY\n';
    output += '═'.repeat(80) + '\n';
    const summary = this.getConversationSummary();
    output += `Total Requests: ${summary.totalRequests}\n`;
    output += `Total Responses: ${summary.totalResponses}\n`;
    output += `Successful: ${summary.successfulResponses}, Failed: ${summary.failedResponses}\n`;
    output += `Average Latency: ${summary.averageLatency.toFixed(2)}ms\n`;
    output += `Total Tokens Used: ${summary.totalTokensUsed}\n`;

    fs.writeFileSync(logFile, output);
    return logFile;
  }

  /**
   * Clear logs (for testing)
   */
  clear() {
    this.conversationLog = [];
    this.requestCount = 0;
    this.saveLog();
  }
}

// Export singleton instance
const mcpMediator = new MCPMediator();
module.exports = { MCPMediator, mcpMediator };
