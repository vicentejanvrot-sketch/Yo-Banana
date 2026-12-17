Pod::Spec.new do |s|
  s.name           = 'GlassesDisplay'
  s.version        = '1.0.0'
  s.summary        = 'Shows part of the app on glasses plugged in as a second screen.'
  s.description    = 'Shows part of the app on glasses plugged in as a second screen.'
  s.author         = ''
  s.homepage       = 'https://github.com/vicentejanvrot-sketch/yo-banana'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift}"
end
