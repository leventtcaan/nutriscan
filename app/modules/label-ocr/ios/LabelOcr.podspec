Pod::Spec.new do |s|
  s.name           = 'LabelOcr'
  s.version        = '1.0.0'
  s.summary        = 'Reads the text on a food label with Apple Vision, on the phone.'
  s.author         = 'NutriScan'
  s.homepage       = 'https://github.com/leventtcaan/nutriscan'
  s.license        = 'Proprietary'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
