/**
 * LIVE EXECUTION LOGGER
 * 
 * Captures complete conversation and execution trace during live Adion Browse usage
 * 
 * Flow:
 * User Input (UI) → Logger captures
 * User Input sent to ModelClient → Logger captures
 * Model Response → Logger captures
 * Actions Executed → Logger captures
 * Browser State Changes → Logger captures
 * Verification Results → Logger captures
 * 
 * Exports:
 * - JSON logs (machine-readable)
 * - Readable logs (human-readable)
 * - Real-time console output
 * - Complete trace for analysis
 */

const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');

class LiveExecutionLogger extends EventEmitter {
  constructor(options = {}) {
    super();
    
    this.logDir = options.logDir || path.join(__dirname, '../../.data/live-logs');
    this.enableConsole = options.enableConsole !== false;
    this.enableFile = options.enableFile !== false;
    
    this.sessionId = this.generateSessionId();
    this.startTime = Date.now();
    this.logs = [];
    this.requestCount = 0;
    this.actionCount = 0;
    this.verificationCount = 0;
    
    // Ensure log directory exists
    this.ensureLogDir();
    
    console.log(`\n${'═'.repeat(80)}`);
    console.log(`[LIVE LOGGER] Session started: ${this.sessionId}`);
    console.log(`[LIVE LOGGER] Log directory: ${this.logDir}`);
    console.log(`${'═'.repeat(80)}\n`);
  }

  ensureLogDir() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  generateSessionId() {
    return `session-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  }

  /**
   * Log user input from UI
   */
  logUserInput(input, source = 'ui') {
    const timestamp = new Date().toISOString();
    const entry = {
      timestamp,
      type: 'USER_INPUT',
      source, // 'ui', 'voice', 'text'
      input,
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);
    this.printLog('[USER INPUT]', input, timestamp, 'cyan');
    this.saveLog();
  }

  /**
   * Log outgoing request to AI model
   */
  logOutgoingRequest(taskDescription, requestPayload, metadata = {}) {
    this.requestCount++;
    const timestamp = new Date().toISOString();
    
    const entry = {
      timestamp,
      type: 'OUTGOING_REQUEST',
      requestId: this.requestCount,
      task: taskDescription,
      payload: {
        prompt: requestPayload.prompt || '',
        model: requestPayload.model || 'unknown',
        temperature: requestPayload.temperature || 0.7,
        maxTokens: requestPayload.maxTokens || 2000,
        messageCount: requestPayload.messages?.length || 0
      },
      metadata: {
        source: metadata.source || 'agentRuntime',
        priority: metadata.priority || 'normal',
        ...metadata
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);
    
    this.printLog(
      `[REQUEST #${this.requestCount}]`,
      `Task: ${taskDescription}`,
      timestamp,
      'yellow'
    );
    this.printLog('', `Model: ${requestPayload.model}`, timestamp, 'yellow');
    this.printLog('', `Prompt (first 100 chars): ${requestPayload.prompt?.substring(0, 100)}...`, timestamp, 'yellow');
    
    this.saveLog();
    return this.requestCount;
  }

  /**
   * Log incoming response from AI model
   */
  logIncomingResponse(modelResponse, requestId, metadata = {}) {
    const timestamp = new Date().toISOString();
    const latency = metadata.latency_ms || 0;

    const entry = {
      timestamp,
      type: 'INCOMING_RESPONSE',
      requestId,
      response: {
        content: modelResponse.content || modelResponse.text || '',
        contentLength: (modelResponse.content || '').length,
        model: modelResponse.model || 'unknown',
        finishReason: modelResponse.finish_reason || 'unknown',
        tokens: metadata.tokens || { input: 0, output: 0 }
      },
      latency: latency,
      metadata: {
        provider: metadata.provider || 'unknown',
        success: metadata.success !== false,
        error: metadata.error || null,
        ...metadata
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);

    this.printLog(
      `[RESPONSE #${requestId}]`,
      `Latency: ${latency}ms`,
      timestamp,
      'green'
    );
    this.printLog('', `Provider: ${metadata.provider || 'unknown'}`, timestamp, 'green');
    this.printLog('', `Tokens: ${entry.response.tokens.input} in, ${entry.response.tokens.output} out`, timestamp, 'green');
    this.printLog('', `Status: ${metadata.success ? '✓ SUCCESS' : '✗ FAILED'}`, timestamp, 'green');
    this.printLog('', `Content (first 100 chars): ${entry.response.content.substring(0, 100)}...`, timestamp, 'green');

    this.saveLog();
  }

  /**
   * Log action execution
   */
  logActionExecution(actionType, params, result = {}, metadata = {}) {
    this.actionCount++;
    const timestamp = new Date().toISOString();

    const entry = {
      timestamp,
      type: 'ACTION_EXECUTION',
      actionId: this.actionCount,
      action: {
        type: actionType,
        params: params || {}
      },
      result: {
        success: result.success !== false,
        message: result.message || 'Action executed',
        duration: result.duration || 0,
        error: result.error || null
      },
      metadata: {
        requestId: metadata.requestId,
        ...metadata
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);

    const statusIcon = result.success ? '✓' : '✗';
    const statusColor = result.success ? 'green' : 'red';

    this.printLog(
      `[ACTION #${this.actionCount}]`,
      `${statusIcon} ${actionType}`,
      timestamp,
      statusColor
    );
    this.printLog('', `Params: ${JSON.stringify(params)}`, timestamp, statusColor);
    this.printLog('', `Duration: ${result.duration}ms`, timestamp, statusColor);
    if (result.error) {
      this.printLog('', `Error: ${result.error}`, timestamp, 'red');
    }

    this.saveLog();
  }

  /**
   * Log verification results
   */
  logVerification(step, result, details = {}) {
    this.verificationCount++;
    const timestamp = new Date().toISOString();

    const entry = {
      timestamp,
      type: 'VERIFICATION',
      verificationId: this.verificationCount,
      step,
      result, // 'SUCCESS', 'FAILED', 'PENDING'
      details: {
        expected: details.expected,
        actual: details.actual,
        ...details
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);

    const statusIcon = result === 'SUCCESS' ? '✓' : (result === 'FAILED' ? '✗' : '⏳');
    const statusColor = result === 'SUCCESS' ? 'green' : (result === 'FAILED' ? 'red' : 'yellow');

    this.printLog(
      `[VERIFICATION #${this.verificationCount}]`,
      `${statusIcon} ${step}`,
      timestamp,
      statusColor
    );
    this.printLog('', `Result: ${result}`, timestamp, statusColor);
    if (details.expected) {
      this.printLog('', `Expected: ${details.expected}`, timestamp, statusColor);
    }
    if (details.actual) {
      this.printLog('', `Actual: ${details.actual}`, timestamp, statusColor);
    }

    this.saveLog();
  }

  /**
   * Log DOM state changes
   */
  logDOMStateChange(before, after, description = '') {
    const timestamp = new Date().toISOString();

    const entry = {
      timestamp,
      type: 'DOM_STATE_CHANGE',
      description,
      before: {
        url: before.url,
        title: before.title,
        elementCount: before.elementCount,
        focusedElement: before.focusedElement
      },
      after: {
        url: after.url,
        title: after.title,
        elementCount: after.elementCount,
        focusedElement: after.focusedElement
      },
      changed: {
        urlChanged: before.url !== after.url,
        titleChanged: before.title !== after.title,
        elementCountChanged: before.elementCount !== after.elementCount,
        focusChanged: before.focusedElement !== after.focusedElement
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);

    this.printLog(
      '[DOM CHANGE]',
      description || 'DOM state updated',
      timestamp,
      'blue'
    );
    
    if (entry.changed.urlChanged) {
      this.printLog('', `URL: ${before.url} → ${after.url}`, timestamp, 'blue');
    }
    if (entry.changed.titleChanged) {
      this.printLog('', `Title: ${before.title} → ${after.title}`, timestamp, 'blue');
    }
    if (entry.changed.elementCountChanged) {
      this.printLog('', `Elements: ${before.elementCount} → ${after.elementCount}`, timestamp, 'blue');
    }

    this.saveLog();
  }

  /**
   * Log error/exception
   */
  logError(error, context = {}) {
    const timestamp = new Date().toISOString();

    const entry = {
      timestamp,
      type: 'ERROR',
      error: {
        message: error.message || String(error),
        stack: error.stack || '',
        name: error.name || 'Unknown'
      },
      context: {
        ...context
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);

    this.printLog(
      '[ERROR]',
      error.message || String(error),
      timestamp,
      'red'
    );
    this.printLog('', `Stack: ${error.stack || 'N/A'}`, timestamp, 'red');

    this.saveLog();
  }

  /**
   * Log task completion
   */
  logTaskCompletion(taskDescription, result, statistics = {}) {
    const timestamp = new Date().toISOString();
    const duration = Date.now() - this.startTime;

    const entry = {
      timestamp,
      type: 'TASK_COMPLETION',
      task: taskDescription,
      result: result, // 'SUCCESS', 'FAILED', 'PARTIAL'
      statistics: {
        duration,
        requestCount: this.requestCount,
        actionCount: this.actionCount,
        verificationCount: this.verificationCount,
        errorCount: this.logs.filter(l => l.type === 'ERROR').length,
        ...statistics
      },
      sequenceNumber: this.logs.length + 1
    };

    this.logs.push(entry);

    const statusIcon = result === 'SUCCESS' ? '✓' : (result === 'FAILED' ? '✗' : '⚠');
    const statusColor = result === 'SUCCESS' ? 'green' : (result === 'FAILED' ? 'red' : 'yellow');

    this.printLog(
      '[TASK COMPLETION]',
      `${statusIcon} ${taskDescription}`,
      timestamp,
      statusColor
    );
    this.printLog('', `Result: ${result}`, timestamp, statusColor);
    this.printLog('', `Duration: ${(duration / 1000).toFixed(2)}s`, timestamp, statusColor);
    this.printLog('', `Requests: ${this.requestCount}, Actions: ${this.actionCount}, Verifications: ${this.verificationCount}`, timestamp, statusColor);

    this.saveLog();
  }

  /**
   * Print formatted log to console
   */
  printLog(label, message, timestamp, color = 'white') {
    if (!this.enableConsole) return;

    const colors = {
      'cyan': '\x1b[36m',
      'yellow': '\x1b[33m',
      'green': '\x1b[32m',
      'red': '\x1b[31m',
      'blue': '\x1b[34m',
      'magenta': '\x1b[35m',
      'white': '\x1b[37m',
      'reset': '\x1b[0m'
    };

    const colorCode = colors[color] || colors['white'];
    const timeStr = new Date(timestamp).toISOString().split('T')[1].split('.')[0];
    
    if (label) {
      console.log(`${colorCode}${label} ${timeStr} ${message}${colors['reset']}`);
    } else {
      console.log(`${colorCode}  → ${message}${colors['reset']}`);
    }
  }

  /**
   * Save logs to file
   */
  saveLog() {
    if (!this.enableFile) return;

    // JSON format
    const jsonPath = path.join(this.logDir, `${this.sessionId}-complete.json`);
    const jsonData = {
      sessionId: this.sessionId,
      startTime: this.startTime,
      timestamp: new Date().toISOString(),
      statistics: {
        totalLogs: this.logs.length,
        requestCount: this.requestCount,
        actionCount: this.actionCount,
        verificationCount: this.verificationCount,
        errorCount: this.logs.filter(l => l.type === 'ERROR').length,
        durationSeconds: (Date.now() - this.startTime) / 1000
      },
      logs: this.logs
    };

    try {
      fs.writeFileSync(jsonPath, JSON.stringify(jsonData, null, 2));
    } catch (error) {
      console.error('Failed to save JSON log:', error);
    }

    // Readable format
    const readablePath = path.join(this.logDir, `${this.sessionId}-readable.txt`);
    let readable = this.generateReadableLog();

    try {
      fs.writeFileSync(readablePath, readable);
    } catch (error) {
      console.error('Failed to save readable log:', error);
    }
  }

  /**
   * Generate human-readable log
   */
  generateReadableLog() {
    let output = '';

    output += `╔${('═'.repeat(78))}╗\n`;
    output += `║${' ADION BROWSE - LIVE EXECUTION LOG'.padEnd(79)}║\n`;
    output += `║${` Session: ${this.sessionId}`.padEnd(79)}║\n`;
    output += `║${` Start Time: ${new Date(this.startTime).toISOString()}`.padEnd(79)}║\n`;
    output += `╚${('═'.repeat(78))}╝\n\n`;

    for (const log of this.logs) {
      output += this.formatLogEntry(log);
    }

    // Summary
    output += `\n${'═'.repeat(80)}\n`;
    output += `SUMMARY\n`;
    output += `${'═'.repeat(80)}\n`;
    output += `Total Logs: ${this.logs.length}\n`;
    output += `Requests: ${this.requestCount}\n`;
    output += `Actions: ${this.actionCount}\n`;
    output += `Verifications: ${this.verificationCount}\n`;
    output += `Errors: ${this.logs.filter(l => l.type === 'ERROR').length}\n`;
    output += `Duration: ${((Date.now() - this.startTime) / 1000).toFixed(2)}s\n`;

    return output;
  }

  /**
   * Format individual log entry for readable output
   */
  formatLogEntry(log) {
    let output = '';

    switch (log.type) {
      case 'USER_INPUT':
        output += `\n[USER INPUT] ${log.timestamp}\n`;
        output += `─── Input from ${log.source} ───\n`;
        output += `${log.input}\n`;
        break;

      case 'OUTGOING_REQUEST':
        output += `\n[REQUEST #${log.requestId}] ${log.timestamp}\n`;
        output += `─── Outgoing to Model ───\n`;
        output += `Task: ${log.task}\n`;
        output += `Model: ${log.payload.model}\n`;
        output += `Prompt: ${log.payload.prompt}\n`;
        break;

      case 'INCOMING_RESPONSE':
        output += `\n[RESPONSE #${log.requestId}] ${log.timestamp}\n`;
        output += `─── Incoming from Model ───\n`;
        output += `Latency: ${log.latency}ms\n`;
        output += `Provider: ${log.metadata.provider}\n`;
        output += `Tokens: ${log.response.tokens.input} in, ${log.response.tokens.output} out\n`;
        output += `Status: ${log.metadata.success ? '✓ SUCCESS' : '✗ FAILED'}\n`;
        output += `Response: ${log.response.content.substring(0, 300)}...\n`;
        break;

      case 'ACTION_EXECUTION':
        output += `\n[ACTION #${log.actionId}] ${log.timestamp}\n`;
        output += `─── Action Execution ───\n`;
        output += `Type: ${log.action.type}\n`;
        output += `Params: ${JSON.stringify(log.action.params)}\n`;
        output += `Result: ${log.result.success ? '✓ SUCCESS' : '✗ FAILED'}\n`;
        output += `Duration: ${log.result.duration}ms\n`;
        if (log.result.error) {
          output += `Error: ${log.result.error}\n`;
        }
        break;

      case 'VERIFICATION':
        output += `\n[VERIFICATION #${log.verificationId}] ${log.timestamp}\n`;
        output += `─── Verification Result ───\n`;
        output += `Step: ${log.step}\n`;
        output += `Result: ${log.result}\n`;
        if (log.details.expected) output += `Expected: ${log.details.expected}\n`;
        if (log.details.actual) output += `Actual: ${log.details.actual}\n`;
        break;

      case 'DOM_STATE_CHANGE':
        output += `\n[DOM CHANGE] ${log.timestamp}\n`;
        output += `─── DOM State Change ───\n`;
        output += `Description: ${log.description}\n`;
        if (log.changed.urlChanged) output += `URL: ${log.before.url} → ${log.after.url}\n`;
        if (log.changed.titleChanged) output += `Title: ${log.before.title} → ${log.after.title}\n`;
        break;

      case 'ERROR':
        output += `\n[ERROR] ${log.timestamp}\n`;
        output += `─── Error ───\n`;
        output += `Message: ${log.error.message}\n`;
        output += `Stack: ${log.error.stack}\n`;
        break;

      case 'TASK_COMPLETION':
        output += `\n[TASK COMPLETION] ${log.timestamp}\n`;
        output += `─── Task Result ───\n`;
        output += `Task: ${log.task}\n`;
        output += `Result: ${log.result}\n`;
        output += `Duration: ${(log.statistics.duration / 1000).toFixed(2)}s\n`;
        output += `Requests: ${log.statistics.requestCount}\n`;
        output += `Actions: ${log.statistics.actionCount}\n`;
        output += `Verifications: ${log.statistics.verificationCount}\n`;
        break;

      default:
        output += `\n[${log.type}] ${log.timestamp}\n`;
        output += `${JSON.stringify(log, null, 2)}\n`;
    }

    return output;
  }

  /**
   * Get complete log data
   */
  getLogs() {
    return this.logs;
  }

  /**
   * Get session summary
   */
  getSummary() {
    return {
      sessionId: this.sessionId,
      startTime: new Date(this.startTime).toISOString(),
      duration: (Date.now() - this.startTime) / 1000,
      totalLogs: this.logs.length,
      requestCount: this.requestCount,
      actionCount: this.actionCount,
      verificationCount: this.verificationCount,
      errorCount: this.logs.filter(l => l.type === 'ERROR').length,
      taskCompletions: this.logs.filter(l => l.type === 'TASK_COMPLETION').length
    };
  }

  /**
   * Export logs to file
   */
  exportLogs() {
    this.saveLog();

    const jsonPath = path.join(this.logDir, `${this.sessionId}-complete.json`);
    const readablePath = path.join(this.logDir, `${this.sessionId}-readable.txt`);

    return {
      jsonPath,
      readablePath,
      sessionId: this.sessionId
    };
  }
}

// Export singleton instance
const liveLogger = new LiveExecutionLogger();

module.exports = { LiveExecutionLogger, liveLogger };
