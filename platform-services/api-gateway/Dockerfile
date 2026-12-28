FROM eclipse-temurin:21-jre
WORKDIR /app
COPY api-gateway/target/api-gateway-0.1.0.jar app.jar
ENV AICODING_SERVICE=api-gateway
EXPOSE 8088
ENTRYPOINT ["java","-jar","/app/app.jar"]
