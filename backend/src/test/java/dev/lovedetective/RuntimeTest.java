package dev.lovedetective;

import java.io.IOException;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;

import static org.assertj.core.api.Assertions.assertThat;

class RuntimeTest {
    @Test
    void runsOnJava21() {
        assertThat(Runtime.version().feature()).isEqualTo(21);
    }

    @Test
    void localProfileDoesNotExposeManagementOrMutateSchema() throws IOException {
        var settings = new YamlPropertySourceLoader()
                .load("local", new ClassPathResource("application.yaml")).getFirst();
        assertThat(settings.getProperty("server.address")).isEqualTo("127.0.0.1");
        assertThat(settings.getProperty("spring.jpa.hibernate.ddl-auto")).isEqualTo("none");
        assertThat(settings.getProperty("management.endpoint.health.show-details")).isEqualTo("never");
        assertThat(settings.getProperty("management.endpoints.web.exposure.include"))
                .isEqualTo("health,prometheus");
    }
}
