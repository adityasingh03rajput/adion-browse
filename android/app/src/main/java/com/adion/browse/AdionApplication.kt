package com.adion.browse

import android.app.Application
import com.adion.browse.data.SettingsRepository

class AdionApplication : Application() {
    lateinit var settingsRepository: SettingsRepository
        private set

    override fun onCreate() {
        super.onCreate()
        settingsRepository = SettingsRepository(this)
        settingsRepository.importProvisionedSettingsIfPresent()
    }
}
