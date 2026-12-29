# Local, bounded, mono PCM from the browser. Never capture a system microphone here.
param([string]$Locale='zh-CN')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$available = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()
$language = $available | Where-Object { $_.Culture.Name -eq $Locale } | Select-Object -First 1
if (-not $language -and $Locale -notlike 'zh-*') {
  $language = $available | Where-Object { $_.Culture.TwoLetterISOLanguageName -eq $Locale.Substring(0,2) } | Select-Object -First 1
}
if (-not $language) { exit 3 }
$stream = [IO.MemoryStream]::new()
$engine = $null
try {
  [Console]::OpenStandardInput().CopyTo($stream)
  $stream.Position = 0
  $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000,[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,[System.Speech.AudioFormat.AudioChannel]::Mono)
  $engine = [System.Speech.Recognition.SpeechRecognitionEngine]::new($language)
  $engine.SetInputToAudioStream($stream,$format)
  $engine.LoadGrammar([System.Speech.Recognition.DictationGrammar]::new())
  $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(12)
  $phrases = @()
  while ($stream.Position -lt $stream.Length) {
    $part = $engine.Recognize()
    if (-not $part) { break }
    if ($part.Text) { $phrases += $part.Text }
    if ($phrases.Count -ge 60) { break }
  }
  [Console]::Write(($phrases -join ' '))
} finally {
  if ($engine) { $engine.Dispose() }
  $stream.Dispose()
}