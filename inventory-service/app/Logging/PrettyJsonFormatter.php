<?php

namespace App\Logging;

use Monolog\Formatter\JsonFormatter;
use Monolog\LogRecord;

/**
 * Formats each Laravel log record written to storage/logs/laravel.log as indented,
 * human-readable multi-line JSON separated by a blank line.
 */
class PrettyJsonFormatter extends JsonFormatter
{
    public function __construct(
        int $batchMode = self::BATCH_MODE_JSON,
        bool $appendNewline = true,
        bool $ignoreEmptyContextAndExtra = true,
        bool $includeStacktraces = true
    ) {
        parent::__construct($batchMode, $appendNewline, $ignoreEmptyContextAndExtra, $includeStacktraces);
        $this->setJsonPrettyPrint(true);
        $this->addJsonEncodeOption(JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    public function format(LogRecord $record): string
    {
        // Append an extra newline so consecutive JSON log objects are visually separated
        return parent::format($record) . "\n";
    }
}
